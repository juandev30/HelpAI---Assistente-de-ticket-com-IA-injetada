"""Rotas administrativas de tickets (painel de atendimento)."""
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AIEvent, Message, Ticket, User, utcnow
from ..schemas import (AIEventOut, MessageCreate, MessageOut, TicketCreate, TicketDetail,
                       TicketUpdate)
from ..services import ai_engine
from ..services.auth import current_user
from ..services.broadcast import publish_event, publish_message, publish_ticket, ticket_out
from ..services.ticket_service import assign_human, create_ticket, get_by_number, log_human_event, mark_resolved

# Todas as rotas exigem login; o nome do atendente vem do usuário autenticado.
router = APIRouter(prefix="/api/tickets", tags=["tickets"], dependencies=[Depends(current_user)])


@router.get("")
def list_tickets(
    db: Session = Depends(get_db),
    status: str | None = Query(default=None, max_length=200),
    priority: str | None = Query(default=None, max_length=100),
    assignee: str | None = Query(default=None, max_length=10, description="ai | human | fila"),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=200, ge=1, le=500),
):
    stmt = select(Ticket)
    if status:
        stmt = stmt.where(Ticket.status.in_(status.split(",")))
    if priority:
        stmt = stmt.where(Ticket.priority.in_(priority.split(",")))
    if assignee:
        stmt = stmt.where(Ticket.assignee_type == assignee)
    if q:
        like = f"%{q.strip()}%"
        conds = [Ticket.customer_name.ilike(like), Ticket.subject.ilike(like), Ticket.description.ilike(like)]
        if q.strip().lstrip("#").isdigit():
            conds.append(Ticket.number == int(q.strip().lstrip("#")))
        stmt = stmt.where(or_(*conds))
    tickets = db.scalars(stmt.order_by(Ticket.updated_at.desc()).limit(limit))
    return [ticket_out(db, t) for t in tickets]


@router.post("", status_code=201)
async def create(data: TicketCreate, background: BackgroundTasks, db: Session = Depends(get_db)):
    ticket = create_ticket(db, data)
    db.commit()
    await publish_ticket(ticket.id)
    background.add_task(ai_engine.process_ticket, ticket.id)
    return ticket_out(db, ticket)


@router.get("/{number}", response_model=TicketDetail)
def detail(number: int, db: Session = Depends(get_db)):
    ticket = get_by_number(db, number)
    data = TicketDetail.model_validate(ticket).model_dump()
    data.update(ticket_out(db, ticket))
    data["messages"] = [MessageOut.model_validate(m).model_dump() for m in ticket.messages]
    data["events"] = [AIEventOut.model_validate(e).model_dump() for e in ticket.events]
    return data


@router.post("/{number}/messages", status_code=201)
async def agent_message(number: int, body: MessageCreate, db: Session = Depends(get_db),
                        user: User = Depends(current_user)):
    """Mensagem de atendente. Responder ao cliente = assumir o ticket (a IA é pausada)."""
    ticket = get_by_number(db, number)
    if ticket.status == "encerrado":
        raise HTTPException(409, "Ticket encerrado: reabra-o alterando o status para enviar mensagens.")
    agent = user.name
    event = None
    if not body.internal:
        event = assign_human(db, ticket, agent)
        ticket.status = "aguardando_cliente"
        ticket.first_response_at = ticket.first_response_at or utcnow()
    msg = Message(ticket_id=ticket.id, sender_type="agent", sender_name=agent, content=body.content, internal=body.internal)
    db.add(msg)
    ticket.updated_at = utcnow()
    db.commit()
    if event:
        await publish_event(event)
    await publish_message(msg)
    await publish_ticket(ticket.id)
    return MessageOut.model_validate(msg).model_dump()


@router.patch("/{number}")
async def update(number: int, body: TicketUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    ticket = get_by_number(db, number)
    agent = user.name
    changes = []
    if body.priority and body.priority != ticket.priority:
        changes.append(f"prioridade {ticket.priority} → {body.priority}")
        ticket.priority = body.priority
    if body.status and body.status != ticket.status:
        changes.append(f"status {ticket.status} → {body.status}")
        if body.status == "resolvido":
            mark_resolved(ticket, "human" if ticket.assignee_type == "human" or ticket.escalated else "ai")
        elif body.status == "encerrado":
            if not ticket.resolved_at:
                mark_resolved(ticket, "human")
            ticket.status = "encerrado"
            ticket.ai_state = "idle" if ticket.assignee_type != "human" else ticket.ai_state
        else:
            ticket.status = body.status
            if body.status not in ("resolvido", "encerrado"):
                ticket.resolved_at = None
                ticket.resolved_by = None
    event = None
    if changes:
        event = log_human_event(db, ticket, f"{agent} alterou o ticket", "; ".join(changes))
        ticket.updated_at = utcnow()
    db.commit()
    if event:
        await publish_event(event)
    await publish_ticket(ticket.id)
    return ticket_out(db, ticket)


@router.post("/{number}/assign")
async def assign(number: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """O usuário logado assume o ticket."""
    ticket = get_by_number(db, number)
    if ticket.status == "encerrado":
        raise HTTPException(409, "Ticket encerrado.")
    event = assign_human(db, ticket, user.name)
    db.commit()
    if event:
        await publish_event(event)
    await publish_ticket(ticket.id)
    return ticket_out(db, ticket)


@router.post("/{number}/release")
async def release_to_ai(number: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Devolve o ticket para a IA (ela volta a responder novas mensagens do cliente)."""
    ticket = get_by_number(db, number)
    if ticket.status == "encerrado":
        raise HTTPException(409, "Ticket encerrado.")
    name = user.name
    ticket.assignee_type = "ai"
    ticket.assignee_name = None
    ticket.ai_state = "idle"
    event = log_human_event(db, ticket, f"{name} devolveu o ticket para a IA",
                            "A IA voltará a responder automaticamente as próximas mensagens do cliente.")
    db.commit()
    await publish_event(event)
    await publish_ticket(ticket.id)
    return ticket_out(db, ticket)


@router.post("/{number}/reprocess", status_code=202)
async def reprocess(number: int, background: BackgroundTasks, db: Session = Depends(get_db)):
    ticket = get_by_number(db, number)
    if ticket.assignee_type == "human" or ticket.status == "encerrado":
        raise HTTPException(409, "A IA não pode processar um ticket com atendente responsável ou encerrado.")
    ticket.assignee_type = "ai"
    db.commit()
    background.add_task(ai_engine.process_ticket, ticket.id)
    return {"queued": True}


@router.get("/{number}/events")
def events(number: int, db: Session = Depends(get_db)):
    ticket = get_by_number(db, number)
    return [AIEventOut.model_validate(e).model_dump() for e in ticket.events]


activity_router = APIRouter(prefix="/api/activity", tags=["activity"], dependencies=[Depends(current_user)])


@activity_router.get("")
def global_activity(db: Session = Depends(get_db), limit: int = Query(default=80, ge=1, le=300)):
    rows = db.execute(
        select(AIEvent, Ticket.number, Ticket.customer_name)
        .join(Ticket, Ticket.id == AIEvent.ticket_id)
        .order_by(AIEvent.id.desc())
        .limit(limit)
    ).all()
    out = []
    for ev, number, name in rows:
        d = AIEventOut.model_validate(ev).model_dump()
        d["ticket_number"] = number
        d["customer_name"] = name
        out.append(d)
    return out
