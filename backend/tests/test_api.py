"""Testes básicos de ponta a ponta da API (modo demonstração + Gemini simulado via mock)."""
from app.services import gemini_client


def open_ticket(client, name, contact, subject, text, order=None):
    r = client.post("/api/public/tickets", json={
        "customer_name": name, "customer_contact": contact, "subject": subject, "description": text, "order_number": order,
    })
    assert r.status_code == 201, r.text
    return r.json()["number"]


def detail(client, number):
    r = client.get(f"/api/tickets/{number}")
    assert r.status_code == 200
    return r.json()


def test_health_and_meta(client):
    assert client.get("/api/health").json()["ai_mode"] == "demo"
    meta = client.get("/api/public/meta").json()
    assert meta["restaurant"] == "Restaurante Central"
    assert "GEMINI_API_KEY" not in str(meta)


def test_validation_errors(client):
    r = client.post("/api/public/tickets", json={"customer_name": "", "customer_contact": "xx", "subject": "A", "description": ""})
    assert r.status_code == 422
    fields = {e["field"] for e in r.json()["errors"]}
    assert {"customer_name", "customer_contact", "description"} <= fields


def test_delayed_order_looks_up_real_status(client):
    n = open_ticket(client, "João Silva", "joao.silva@email.com", "Pedido atrasado", "Meu pedido está demorando muito. Já faz 50 minutos.")
    assert n == 1001
    t = detail(client, n)
    assert t["category"] == "atraso_pedido"
    ai = [m for m in t["messages"] if m["sender_type"] == "ai"]
    assert ai and "RC-5501" in ai[-1]["content"] and "Saiu para entrega" in ai[-1]["content"]
    assert ai[-1]["ai_mode"] == "demo"
    tools = {e["tool"] for e in t["events"]}
    assert "consultar_pedido" in tools and "buscar_base_conhecimento" in tools
    assert t["status"] == "resolvido" and t["resolved_by"] == "ai"


def test_unknown_order_asks_customer_then_uses_code(client):
    n = open_ticket(client, "Zé Ninguém", "ze@exemplo.com", "Pedido atrasado", "Meu pedido não chegou ainda")
    t = detail(client, n)
    assert t["status"] == "aguardando_cliente"
    r = client.post(f"/api/public/tickets/{n}/messages", json={"contact": "ze@exemplo.com", "content": "É o pedido RC-9999"})
    assert r.status_code == 201
    t = detail(client, n)
    assert t["status"] == "aguardando_atendente" and t["escalated"]


def test_vegetarian_menu_uses_registered_menu(client):
    n = open_ticket(client, "Maria", "maria@email.com", "Dúvida sobre cardápio", "Vocês têm opções vegetarianas?")
    t = detail(client, n)
    reply = [m for m in t["messages"] if m["sender_type"] == "ai"][-1]["content"]
    assert "Burger de Grão-de-Bico" in reply and "R$ 36,90" in reply
    assert "Filé à Parmegiana" not in reply
    assert t["status"] == "resolvido"


def test_wrong_order_registers_complaint_and_escalates(client):
    n = open_ticket(client, "Pedro Santos", "pedro.santos@email.com", "Pedido errado ou incompleto", "Recebi um hambúrguer diferente do que pedi.")
    t = detail(client, n)
    assert t["category"] == "pedido_errado"
    assert t["status"] == "aguardando_atendente" and t["escalated"]
    assert any(m["internal"] and "Reclamação registrada" in m["content"] for m in t["messages"])
    # nota interna não aparece para o cliente
    pub = client.post(f"/api/public/tickets/{n}/lookup", json={"contact": "pedro.santos@email.com"}).json()
    assert not any("Reclamação registrada" in m["content"] for m in pub["messages"])


def test_refund_is_never_automatic(client):
    n = open_ticket(client, "Ana Costa", "ana.costa@email.com", "Reembolso", "Quero meu dinheiro de volta.")
    t = detail(client, n)
    assert t["category"] == "reembolso"
    assert t["status"] == "aguardando_atendente"
    assert "reembolso" in t["escalation_reason"].lower()
    reply = [m for m in t["messages"] if m["sender_type"] == "ai"][-1]["content"].lower()
    assert "não são realizados automaticamente" in reply


def test_customer_asks_for_human(client):
    n = open_ticket(client, "Carla", "carla@email.com", "Outro", "Quero falar com um atendente, por favor")
    t = detail(client, n)
    assert t["status"] == "aguardando_atendente"
    assert "atendimento humano" in t["escalation_reason"]


def test_human_takeover_blocks_ai(client):
    n = open_ticket(client, "Maria", "maria@email.com", "Dúvida sobre cardápio", "Qual o preço da pizza margherita?")
    r = client.post(f"/api/tickets/{n}/assign", json={"agent_name": "Marcos"})
    assert r.json()["assignee_type"] == "human"
    ai_before = len([m for m in detail(client, n)["messages"] if m["sender_type"] == "ai"])
    client.post(f"/api/public/tickets/{n}/messages", json={"contact": "maria@email.com", "content": "E qual o horário de domingo?"})
    t = detail(client, n)
    assert len([m for m in t["messages"] if m["sender_type"] == "ai"]) == ai_before
    assert t["status"] == "aguardando_atendente"
    r = client.post(f"/api/tickets/{n}/messages", json={"content": "Domingo abrimos das 11h às 22h.", "agent_name": "Marcos"})
    assert r.status_code == 201
    assert detail(client, n)["status"] == "aguardando_cliente"


def test_status_priority_and_close(client):
    n = open_ticket(client, "Bruno", "bruno@email.com", "Pagamento", "Aceitam pix?")
    r = client.patch(f"/api/tickets/{n}", json={"priority": "urgente", "status": "encerrado", "agent_name": "Letícia"})
    assert r.json()["priority"] == "urgente" and r.json()["status"] == "encerrado"
    r = client.post(f"/api/public/tickets/{n}/messages", json={"contact": "bruno@email.com", "content": "oi"})
    assert r.status_code == 409


def test_public_access_requires_matching_contact(client):
    n = open_ticket(client, "Bruno", "bruno@email.com", "Pagamento", "Aceitam pix?")
    assert client.post(f"/api/public/tickets/{n}/lookup", json={"contact": "outro@email.com"}).status_code == 404


def test_knowledge_crud(client):
    r = client.post("/api/knowledge", json={"category": "faq", "title": "Estacionamento", "content": "Temos estacionamento gratuito para clientes.", "tags": "estacionamento carro"})
    assert r.status_code == 201
    kid = r.json()["id"]
    n = open_ticket(client, "Rafa", "rafa@email.com", "Outro", "Vocês têm estacionamento?")
    reply = [m for m in detail(client, n)["messages"] if m["sender_type"] == "ai"][-1]["content"]
    assert "estacionamento gratuito" in reply
    assert client.delete(f"/api/knowledge/{kid}").status_code == 204


def test_dashboard(client):
    open_ticket(client, "Ana Costa", "ana.costa@email.com", "Reembolso", "Quero meu dinheiro de volta.")
    open_ticket(client, "Maria", "maria@email.com", "Dúvida sobre cardápio", "Vocês têm opções vegetarianas?")
    k = client.get("/api/dashboard").json()["kpis"]
    assert k["total"] == 2 and k["resolvidos_ia"] == 1 and k["encaminhados_humano"] == 1
    assert k["taxa_resolucao_automatica"] == 100


def test_gemini_mode_safety_rules_override_model(client, gemini_mode, monkeypatch):
    """Mesmo que o modelo diga 'resolve', reembolso SEMPRE vai para humano."""
    calls = []

    async def fake_generate(system, prompt, temperature=0.2):
        calls.append(prompt)
        if len(calls) == 1:
            return {"category": "outro", "priority": "baixa", "summary": "Cliente quer o dinheiro", "wants_human": False,
                    "serious_complaint": False, "refund_request": False, "is_thanks": False, "vegetarian_query": False, "order_code": None}
        return {"reply": "Entendo. Um atendente vai analisar seu pedido de reembolso.", "outcome": "resolve", "justification": "teste"}

    monkeypatch.setattr(gemini_client, "generate_json", fake_generate)
    n = open_ticket(client, "Ana Costa", "ana.costa@email.com", "Reembolso", "Quero meu dinheiro de volta.")
    t = detail(client, n)
    assert t["ai_mode"] == "gemini" and t["category"] == "reembolso"
    assert t["status"] == "aguardando_atendente"
    assert [m for m in t["messages"] if m["sender_type"] == "ai"][-1]["ai_mode"] == "gemini"
    assert '"obrigatoria": true' in calls[1]


def test_gemini_failure_escalates_without_fake_answer(client, gemini_mode, monkeypatch):
    async def broken(*a, **k):
        raise gemini_client.GeminiError("Gemini respondeu 401: API key inválida")

    monkeypatch.setattr(gemini_client, "generate_json", broken)
    n = open_ticket(client, "Maria", "maria@email.com", "Dúvida sobre cardápio", "Vocês têm opções vegetarianas?")
    t = detail(client, n)
    assert t["status"] == "aguardando_atendente" and t["ai_state"] == "error"
    assert not any(m["sender_type"] == "ai" for m in t["messages"])


def test_public_websocket_receives_updates(client):
    n = open_ticket(client, "Maria", "maria@email.com", "Dúvida sobre cardápio", "Qual o horário de domingo?")
    with client.websocket_connect(f"/ws/public/{n}") as ws:
        ws.send_text('{"contact": "maria@email.com"}')
        assert ws.receive_json()["type"] == "ready"
        client.post(f"/api/tickets/{n}/messages", json={"content": "Olá Maria!", "agent_name": "Marcos"})
        seen = [ws.receive_json()["type"] for _ in range(3)]
        assert "message.created" in seen


def test_public_websocket_rejects_wrong_contact(client):
    n = open_ticket(client, "Maria", "maria@email.com", "Dúvida sobre cardápio", "Qual o horário de domingo?")
    with client.websocket_connect(f"/ws/public/{n}") as ws:
        ws.send_text('{"contact": "intruso@email.com"}')
        import pytest
        from starlette.websockets import WebSocketDisconnect
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
