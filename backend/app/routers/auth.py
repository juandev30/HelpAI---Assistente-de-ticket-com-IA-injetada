"""Login, logout, sessão atual e gestão de usuários da área administrativa."""
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User, utcnow
from ..schemas import LoginRequest, PasswordChange, UserCreate, UserOut, UserUpdate
from ..services import auth
from ..services.security import client_ip

router = APIRouter(prefix="/api/auth", tags=["auth"])
users_router = APIRouter(prefix="/api/users", tags=["users"])


@router.post("/login")
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    key = f"{body.email}|{ip}"
    auth.check_not_locked(key, ip)
    user = db.scalar(select(User).where(User.email == body.email))
    if user:
        ok = auth.verify_password(body.password, user.password_hash)
    else:
        auth.burn_password_check(body.password)  # mesmo custo de tempo: não revela se a conta existe
        ok = False
    # Mesma mensagem para e-mail inexistente ou senha errada (não revela quem tem conta)
    if not ok:
        auth.register_failure(key, ip)
        raise HTTPException(401, "E-mail ou senha incorretos.")
    if not user.active:
        raise HTTPException(403, "Este usuário está desativado. Fale com um administrador.")
    auth.clear_failures(key)
    user.last_login_at = utcnow()
    token = auth.create_session(db, user)
    db.commit()
    return {"token": token, "user": UserOut.model_validate(user).model_dump()}


@router.post("/logout", status_code=204)
def logout(token: str | None = Depends(auth.bearer_token), db: Session = Depends(get_db)):
    if token:
        auth.revoke_session(db, token)
        db.commit()


@router.get("/me")
def me(user: User = Depends(auth.current_user)):
    return UserOut.model_validate(user).model_dump()


@router.post("/password", status_code=204)
def change_own_password(body: PasswordChange, user: User = Depends(auth.current_user),
                        token: str | None = Depends(auth.bearer_token), db: Session = Depends(get_db)):
    u = db.get(User, user.id)
    if not auth.verify_password(body.current_password, u.password_hash):
        raise HTTPException(400, "Senha atual incorreta.")
    u.password_hash = auth.hash_password(body.new_password)
    # Encerra as outras sessões e mantém a atual
    auth.revoke_user_sessions(db, u.id, keep_token=token)
    db.commit()


# Gestão de usuários (somente administradores) --------------------------------------
@users_router.get("", response_model=list[UserOut])
def list_users(_: User = Depends(auth.require_admin), db: Session = Depends(get_db)):
    return db.scalars(select(User).order_by(User.active.desc(), User.name)).all()


@users_router.post("", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, _: User = Depends(auth.require_admin), db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "Já existe um usuário com este e-mail.")
    user = User(name=body.name, email=body.email, role=body.role, password_hash=auth.hash_password(body.password))
    db.add(user)
    db.commit()
    return user


def _active_admins(db: Session) -> int:
    return db.scalar(select(func.count(User.id)).where(User.role == "admin", User.active.is_(True))) or 0


@users_router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: UserUpdate, me: User = Depends(auth.require_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Usuário não encontrado.")
    losing_admin = user.role == "admin" and user.active and (body.role == "agente" or body.active is False)
    if losing_admin and _active_admins(db) <= 1:
        raise HTTPException(409, "É preciso manter pelo menos um administrador ativo.")
    if user.id == me.id and (body.active is False or body.role == "agente"):
        raise HTTPException(409, "Você não pode remover o seu próprio acesso de administrador.")
    if body.name is not None:
        user.name = body.name
    if body.role is not None:
        user.role = body.role
    if body.active is not None:
        user.active = body.active
        if not body.active:
            auth.revoke_user_sessions(db, user.id)  # desconecta imediatamente
    if body.password:
        user.password_hash = auth.hash_password(body.password)
        auth.revoke_user_sessions(db, user.id)
    db.commit()
    return user
