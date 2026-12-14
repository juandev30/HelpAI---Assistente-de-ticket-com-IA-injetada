"""Login, sessões e permissões da área administrativa."""
import pytest
from starlette.websockets import WebSocketDisconnect

from conftest import ADMIN, AGENTE, login

PROTECTED = [
    ("get", "/api/tickets"), ("get", "/api/tickets/1001"), ("get", "/api/dashboard"), ("get", "/api/meta"),
    ("get", "/api/activity"), ("get", "/api/knowledge"), ("get", "/api/menu"), ("get", "/api/orders"),
    ("post", "/api/knowledge"), ("post", "/api/tickets/1001/assign"), ("get", "/api/users"),
]


@pytest.mark.parametrize("method,path", PROTECTED)
def test_admin_routes_require_login(anon, method, path):
    assert getattr(anon, method)(path).status_code == 401


def test_invalid_token_rejected(anon):
    assert anon.get("/api/tickets", headers={"Authorization": "Bearer inventado"}).status_code == 401


def test_customer_portal_stays_public(anon):
    assert anon.get("/api/public/meta").status_code == 200
    r = anon.post("/api/public/tickets", json={"customer_name": "Maria", "customer_contact": "maria@email.com",
                                               "subject": "Outro", "description": "Vocês abrem domingo?"})
    assert r.status_code == 201


def test_login_success_and_me(anon):
    h = login(anon, ADMIN)
    me = anon.get("/api/auth/me", headers=h).json()
    assert me["email"] == ADMIN["email"] and me["role"] == "admin"
    assert "password" not in str(me)


def test_wrong_password_same_message_as_unknown_email(anon):
    r1 = anon.post("/api/auth/login", json={"email": ADMIN["email"], "password": "errada123"})
    r2 = anon.post("/api/auth/login", json={"email": "ninguem@teste.com", "password": "errada123"})
    assert r1.status_code == r2.status_code == 401
    assert r1.json()["detail"] == r2.json()["detail"]


def test_brute_force_lockout(anon):
    for _ in range(5):
        anon.post("/api/auth/login", json={"email": AGENTE["email"], "password": "errada123"})
    r = anon.post("/api/auth/login", json=AGENTE)  # até a senha certa é bloqueada temporariamente
    assert r.status_code == 429


def test_logout_invalidates_token(anon):
    h = login(anon, ADMIN)
    assert anon.post("/api/auth/logout", headers=h).status_code == 204
    assert anon.get("/api/tickets", headers=h).status_code == 401


def test_agent_name_comes_from_login(anon):
    h = login(anon, AGENTE)
    n = anon.post("/api/public/tickets", json={"customer_name": "Bruno", "customer_contact": "bruno@email.com",
                                               "subject": "Outro", "description": "Quero falar com um atendente"}).json()["number"]
    anon.post(f"/api/tickets/{n}/messages", headers=h, json={"content": "Oi!", "agent_name": "Nome Falso"})
    t = anon.get(f"/api/tickets/{n}", headers=h).json()
    assert t["assignee_name"] == "Agente Teste"
    assert t["messages"][-1]["sender_name"] == "Agente Teste"


def test_agent_cannot_manage_users(anon):
    h = login(anon, AGENTE)
    assert anon.get("/api/users", headers=h).status_code == 403
    r = anon.post("/api/users", headers=h, json={"name": "X", "email": "x@x.com", "password": "Senha1234"})
    assert r.status_code == 403


def test_admin_creates_user_who_can_login(anon):
    h = login(anon, ADMIN)
    r = anon.post("/api/users", headers=h, json={"name": "Carla", "email": "carla@teste.com", "password": "Carla1234", "role": "agente"})
    assert r.status_code == 201
    assert anon.post("/api/users", headers=h, json={"name": "Dup", "email": "CARLA@teste.com", "password": "Carla1234"}).status_code == 409
    assert anon.post("/api/users", headers=h, json={"name": "Fraca", "email": "f@teste.com", "password": "12345678"}).status_code == 422
    login(anon, {"email": "carla@teste.com", "password": "Carla1234"})


def test_deactivated_user_is_logged_out_and_blocked(anon):
    h_admin = login(anon, ADMIN)
    h_agent = login(anon, AGENTE)
    agent_id = next(u["id"] for u in anon.get("/api/users", headers=h_admin).json() if u["email"] == AGENTE["email"])
    assert anon.patch(f"/api/users/{agent_id}", headers=h_admin, json={"active": False}).status_code == 200
    assert anon.get("/api/tickets", headers=h_agent).status_code == 401
    assert anon.post("/api/auth/login", json=AGENTE).status_code == 403


def test_cannot_remove_last_admin(anon):
    h = login(anon, ADMIN)
    me = anon.get("/api/auth/me", headers=h).json()
    assert anon.patch(f"/api/users/{me['id']}", headers=h, json={"role": "agente"}).status_code == 409


def test_change_own_password_keeps_current_session(anon):
    h1 = login(anon, AGENTE)
    h2 = login(anon, AGENTE)
    r = anon.post("/api/auth/password", headers=h1, json={"current_password": AGENTE["password"], "new_password": "NovaSenha99"})
    assert r.status_code == 204
    assert anon.get("/api/tickets", headers=h1).status_code == 200   # sessão atual continua
    assert anon.get("/api/tickets", headers=h2).status_code == 401   # outras sessões encerradas
    login(anon, {"email": AGENTE["email"], "password": "NovaSenha99"})


def test_admin_websocket_requires_token(anon):
    with anon.websocket_connect("/ws/admin") as ws:
        ws.send_text('{"token": "invalido"}')
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
    token = login(anon, ADMIN)["Authorization"][7:]
    with anon.websocket_connect("/ws/admin") as ws:
        ws.send_text('{"token": "%s"}' % token)
        assert ws.receive_json()["type"] == "ready"
