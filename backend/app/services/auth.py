"""Autenticação da área administrativa.

- Senhas: PBKDF2-HMAC-SHA256 com salt aleatório (biblioteca padrão, sem dependências extras).
- Sessões: token aleatório de 256 bits entregue ao navegador; no banco fica só o SHA-256 dele,
  então um vazamento do banco não permite reutilizar sessões.
- Proteção contra força bruta: bloqueio temporário após várias senhas erradas.
"""
import hashlib
import hmac
import logging
import secrets
from datetime import timedelta

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db, session_scope
from ..models import AuthSession, User, utcnow
from .security import RateLimiter, login_ip_limiter, make_limiter

log = logging.getLogger("helpia.auth")

PBKDF2_ITERATIONS = 390_000
MAX_FAILED = 5
LOCK_SECONDS = 5 * 60
_LOCK_MESSAGE = "Muitas tentativas de login. Aguarde alguns minutos e tente novamente."
# Falhas por par "e-mail|IP" (bloqueio da conta naquele IP) ...
_failed: RateLimiter = make_limiter("login_email_ip", MAX_FAILED, LOCK_SECONDS, _LOCK_MESSAGE)
# ... e por IP (impede testar muitas contas diferentes a partir do mesmo endereço): login_ip_limiter


# Senhas -------------------------------------------------------------------------
def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), PBKDF2_ITERATIONS).hex()
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iterations, salt, digest = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        calc = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iterations)).hex()
        return hmac.compare_digest(calc, digest)
    except (ValueError, AttributeError):
        return False


_dummy_hash: str | None = None


def burn_password_check(password: str) -> None:
    """Gasta o mesmo tempo de um PBKDF2 real quando o e-mail não existe,
    para que o tempo de resposta não revele quais contas estão cadastradas."""
    global _dummy_hash
    if _dummy_hash is None or int(_dummy_hash.split("$")[1]) != PBKDF2_ITERATIONS:
        _dummy_hash = hash_password(secrets.token_hex(16))
    verify_password(password, _dummy_hash)


# Força bruta ----------------------------------------------------------------------
def check_not_locked(key: str, ip: str) -> None:
    login_ip_limiter.check(ip)
    _failed.check(key)


def register_failure(key: str, ip: str) -> None:
    _failed.hit(key)
    login_ip_limiter.hit(ip)


def clear_failures(key: str) -> None:
    _failed.clear(key)


# Sessões ------------------------------------------------------------------------
def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(token_hash=_token_hash(token), user_id=user.id,
                       expires_at=utcnow() + timedelta(hours=get_settings().session_hours)))
    # Limpa sessões vencidas de vez em quando
    db.execute(delete(AuthSession).where(AuthSession.expires_at < utcnow()))
    return token


def revoke_session(db: Session, token: str) -> None:
    db.execute(delete(AuthSession).where(AuthSession.token_hash == _token_hash(token)))


def revoke_user_sessions(db: Session, user_id: int, keep_token: str | None = None) -> None:
    stmt = delete(AuthSession).where(AuthSession.user_id == user_id)
    if keep_token:
        stmt = stmt.where(AuthSession.token_hash != _token_hash(keep_token))
    db.execute(stmt)


def user_from_token(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    sess = db.scalar(select(AuthSession).where(AuthSession.token_hash == _token_hash(token)))
    if not sess or sess.expires_at < utcnow():
        return None
    user = db.get(User, sess.user_id)
    if not user or not user.active:
        return None
    return user


def user_from_token_standalone(token: str | None) -> User | None:
    """Versão para WebSocket (fora do ciclo de request)."""
    with session_scope() as db:
        user = user_from_token(db, token)
        if user:
            db.expunge(user)
        return user


# Dependências FastAPI --------------------------------------------------------------
def bearer_token(authorization: str | None = Header(default=None)) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


def current_user(token: str | None = Depends(bearer_token), db: Session = Depends(get_db)) -> User:
    user = user_from_token(db, token)
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Faça login para acessar a área administrativa.",
                            headers={"WWW-Authenticate": "Bearer"})
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Apenas administradores podem fazer isso.")
    return user


# Administrador inicial -------------------------------------------------------------
def ensure_initial_admin() -> None:
    """Cria o primeiro administrador a partir do .env se ainda não houver nenhum usuário."""
    s = get_settings()
    with session_scope() as db:
        if db.scalar(select(func.count(User.id))):
            return
        from ..schemas import UserCreate  # import tardio: evita ciclo schemas <-> services

        if not s.admin_email or not s.admin_password:
            log.warning("Nenhum usuário cadastrado. Defina ADMIN_EMAIL e ADMIN_PASSWORD no .env "
                        "e reinicie para criar o administrador inicial.")
            return
        try:
            # Mesmas regras do cadastro pelo painel: e-mail válido e senha forte.
            data = UserCreate(name=s.admin_name or "Administrador", email=s.admin_email,
                              password=s.admin_password, role="admin")
        except ValueError as exc:
            problems = "; ".join(e["msg"].replace("Value error, ", "") for e in getattr(exc, "errors", lambda: [])())
            log.warning("Administrador inicial NÃO criado: ADMIN_EMAIL/ADMIN_PASSWORD inválidos (%s).", problems)
            return
        db.add(User(name=data.name, email=data.email, password_hash=hash_password(data.password), role="admin"))
        log.info("Administrador inicial criado (%s).", _mask_email(data.email))


def _mask_email(email: str) -> str:
    """Evita gravar o e-mail completo nos logs: a***@dominio.com."""
    user, _, domain = email.partition("@")
    return f"{user[:1]}***@{domain}" if domain else "***"
