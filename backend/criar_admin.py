"""Cria (ou promove) um administrador da área administrativa pelo terminal.

Uso recomendado (funciona em qualquer terminal, inclusive o do app):
    .\\criar-admin.ps1          (na pasta raiz do projeto)

O .ps1 lê os dados com o PowerShell e os repassa por variáveis de ambiente
(nunca pela linha de comando). Rodando este arquivo direto, ele pergunta no terminal.
A senha nunca é gravada em texto puro.
"""
import getpass
import os
import sys

from sqlalchemy import select

from app.database import init_db, session_scope
from app.models import User
from app.schemas import UserCreate
from app.services.auth import hash_password, revoke_user_sessions


def main() -> int:
    init_db()
    print("\n=== HelpIA - criar administrador ===\n")
    env_pw = os.environ.pop("HELPIA_ADMIN_PASSWORD", None)
    email = (os.environ.get("HELPIA_ADMIN_EMAIL") or input("E-mail: ")).strip().lower()
    name = (os.environ.get("HELPIA_ADMIN_NAME") or input("Nome: ")).strip()
    while True:
        if env_pw is not None:
            # Senha já lida e confirmada pelo criar-admin.ps1
            pw, confirm = env_pw, env_pw
        else:
            pw = getpass.getpass("Senha (mín. 8, letras e números): ")
            confirm = getpass.getpass("Confirme a senha: ")
        if pw != confirm:
            print("  As senhas não conferem. Tente de novo.\n")
            continue
        try:
            data = UserCreate(name=name or email.split("@")[0], email=email, password=pw, role="admin")
            break
        except Exception as exc:  # validação (e-mail inválido, senha fraca...)
            msgs = [e["msg"].replace("Value error, ", "") for e in getattr(exc, "errors", lambda: [])()]
            print("  " + ("; ".join(msgs) or str(exc)) + "\n")
            if env_pw is not None or any("e-mail" in m for m in msgs):
                return 1

    with session_scope() as db:
        user = db.scalar(select(User).where(User.email == data.email))
        if user:
            user.name, user.role, user.active = data.name, "admin", True
            user.password_hash = hash_password(data.password)
            revoke_user_sessions(db, user.id)
            print(f"\nUsuário {data.email} atualizado: agora é administrador, com a nova senha.")
        else:
            db.add(User(name=data.name, email=data.email, role="admin", password_hash=hash_password(data.password)))
            print(f"\nAdministrador {data.email} criado.")
    print("Entre em http://localhost:5173/admin/login\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
