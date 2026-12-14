"""Campos novos do dashboard: período (?dias=), desempenho por atendente e heatmap em horário local."""
from datetime import datetime, timedelta

from app.database import session_scope
from app.models import Message, Ticket, utcnow
from app.routers.dashboard import HEAT_HOURS, to_local


def _ticket(db, number, created, **kw):
    t = Ticket(number=number, customer_name="Cliente", customer_contact=f"c{number}@exemplo.com", subject="Outro",
               description="x", category=kw.pop("category", "cardapio"), created_at=created, updated_at=created, **kw)
    db.add(t)
    db.flush()
    return t


def _local_noon_utc(days_ago: int) -> datetime:
    """Meio-dia local (America/Sao_Paulo, UTC-3) de `days_ago` dias atrás, como UTC naive."""
    local_today = to_local(utcnow()).date()
    d = local_today - timedelta(days=days_ago)
    return datetime(d.year, d.month, d.day, 15, 0)  # 12h local = 15h UTC


def _seed(db):
    c1 = _local_noon_utc(1)
    ai = _ticket(db, 2001, c1, status="resolvido", resolved_by="ai", resolved_at=c1 + timedelta(minutes=2),
                 first_response_at=c1 + timedelta(seconds=10))
    db.add(Message(ticket_id=ai.id, sender_type="ai", sender_name="HelpIA", content="ok", created_at=c1 + timedelta(seconds=10)))

    c2 = _local_noon_utc(2)
    hu = _ticket(db, 2002, c2, category="reembolso", status="resolvido", resolved_by="human", escalated=True,
                 assignee_type="human", assignee_name="Marcos", resolved_at=c2 + timedelta(minutes=60),
                 first_response_at=c2 + timedelta(seconds=8))
    db.add(Message(ticket_id=hu.id, sender_type="ai", sender_name="HelpIA", content="encaminhado", created_at=c2 + timedelta(seconds=8)))
    db.add(Message(ticket_id=hu.id, sender_type="agent", sender_name="Marcos", content="oi", created_at=c2 + timedelta(minutes=20)))
    db.add(Message(ticket_id=hu.id, sender_type="agent", sender_name="Marcos", content="nota", internal=True,
                   created_at=c2 + timedelta(minutes=1)))

    # Fora do período de 7 dias, mas dentro de 30
    _ticket(db, 2003, _local_noon_utc(20), status="novo")


def test_dashboard_period_agents_and_heatmap(client):
    with session_scope() as db:
        _seed(db)

    d = client.get("/api/dashboard", params={"dias": 7}).json()
    # Campos antigos continuam presentes
    assert {"kpis", "por_dia", "por_categoria", "desempenho_ia", "humano_vs_ia", "por_status"} <= d.keys()
    assert d["kpis"]["total"] == 3

    p = d["periodo"]
    assert p["dias"] == 7 and len(p["por_dia"]) == 7
    assert p["kpis"]["recebidos"] == 2 and p["kpis"]["resolvidos_ia"] == 1 and p["kpis"]["encaminhados_humano"] == 1
    assert p["kpis"]["taxa_resolucao_automatica"] == 50
    assert sum(x["criados"] for x in p["por_dia"]) == 2
    assert sum(x["resolvidos_ia"] + x["com_humano"] + x["outros"] for x in p["por_dia"]) == 2
    assert {c["category"] for c in p["por_categoria"]} == {"cardapio", "reembolso"}

    rows = {r["id"]: r for r in d["por_atendente"]}
    assert d["por_atendente"][0]["id"] == "ia"
    assert rows["ia"]["resolvidos"] == 1 and rows["ia"]["atendidos"] == 2
    assert rows["ia"]["tempo_medio_resolucao_min"] == 2.0
    m = rows["humano:Marcos"]
    assert m["nome"] == "Marcos" and m["resolvidos"] == 1 and m["taxa_resolucao"] == 100
    assert m["tempo_medio_primeira_resposta_s"] == 1200.0  # nota interna não conta como resposta
    assert m["tempo_medio_resolucao_min"] == 60.0

    h = d["heatmap"]
    assert len(h["valores"]) == 7 and all(len(r) == len(HEAT_HOURS) for r in h["valores"])
    assert h["total"] == 2 and h["max"] == 1 and h["fora_da_faixa"] == 0
    col = h["horas"].index(12)  # 15h UTC -> 12h local
    wd = to_local(_local_noon_utc(1)).weekday()
    assert h["valores"][wd][col] >= 1

    d30 = client.get("/api/dashboard", params={"dias": 30}).json()
    assert d30["periodo"]["kpis"]["recebidos"] == 3 and len(d30["periodo"]["por_dia"]) == 30
    assert client.get("/api/dashboard", params={"dias": 0}).status_code == 422


def test_dashboard_previous_period(client):
    with session_scope() as db:
        _ticket(db, 2101, _local_noon_utc(9), status="resolvido", resolved_by="ai",
                resolved_at=_local_noon_utc(9) + timedelta(minutes=1))
    p = client.get("/api/dashboard?dias=7").json()["periodo"]
    assert p["kpis"]["recebidos"] == 0 and p["anterior"]["recebidos"] == 1
