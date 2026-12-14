import os
import sys
import tempfile
from pathlib import Path

import pytest

# Ambiente isolado de testes: SQLite temporário, modo demo, sem pausas.
_tmp = Path(tempfile.mkdtemp()) / "helpia_test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.as_posix()}"
os.environ["GEMINI_API_KEY"] = ""
os.environ["AI_STEP_DELAY"] = "0"
os.environ["SEED_ON_STARTUP"] = "false"
os.environ["ADMIN_EMAIL"] = ""  # os testes criam seus próprios usuários
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.database import Base, engine, session_scope  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_reference_data  # noqa: E402
from app.models import User  # noqa: E402
from app.services import auth as _auth  # noqa: E402
from app.services.auth import hash_password  # noqa: E402

_auth.PBKDF2_ITERATIONS = 1_000  # rápido nos testes; produção usa 390 mil

ADMIN = {"email": "admin@teste.com", "password": "Admin123!"}
AGENTE = {"email": "agente@teste.com", "password": "Agente123!"}


@pytest.fixture()
def anon():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with session_scope() as db:
        seed_reference_data(db)
        db.add(User(name="Admin Teste", email=ADMIN["email"], password_hash=hash_password(ADMIN["password"]), role="admin"))
        db.add(User(name="Agente Teste", email=AGENTE["email"], password_hash=hash_password(AGENTE["password"]), role="agente"))
    from app.services.security import reset_all_limiters
    reset_all_limiters()
    with TestClient(app) as c:
        yield c


def login(c, creds) -> dict:
    r = c.post("/api/auth/login", json=creds)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture()
def client(anon):
    """Cliente autenticado como administrador (usado pelos testes de tickets)."""
    anon.headers.update(login(anon, ADMIN))
    return anon


@pytest.fixture()
def gemini_mode(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    yield settings
