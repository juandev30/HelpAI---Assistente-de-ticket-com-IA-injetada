"""Rotas públicas da Área do Cliente."""
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Message, Ticket, utcnow
from ..schemas import SUBJECT_OPTIONS, CustomerMessageCreate, MessageOut, PublicTicket, TicketCreate, TicketLookup
from ..schemas import _iso as _iso_or_none
from ..services import ai_engine
from ..services.broadcast import publish_message, publish_ticket
from ..services.security import (client_ip, public_lookup_failures_limiter, public_lookups_limiter,
                                 public_messages_ip_limiter, public_messages_ticket_limiter, public_tickets_limiter)
from ..services.ticket_service import create_ticket, get_public

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/meta")
def meta():
    s = get_settings()
    return {"restaurant": s.restaurant_name, "subjects": SUBJECT_OPTIONS, "ai_mode": s.ai_mode}


def authorize_public(db: Session, number: int, contact: str, ip: str) -> Ticket:
    """Valida número + contato com limite de tentativas por IP (contra enumeração de tickets/contatos)."""
    public_lookup_failures_limiter.check(ip)
    try:
        return get_public(db, number, contact)
    except HTTPException:
        public_lookup_failures_limiter.hit(ip)
        raise


def _public_view(ticket) -> dict:
    return PublicTicket(
        number=ticket.number,
        customer_name=ticket.customer_name,
        subject=ticket.subject,
        status=ticket.status,
        priority=ticket.priority,
        assignee_type=ticket.assignee_type,
        assignee_name=ticket.assignee_name,
        created_at=_iso_or_none(ticket.created_at),
        updated_at=_iso_or_none(ticket.updated_at),
        messages=[MessageOut.model_validate(m) for m in ticket.messages if not m.internal],
    ).model_dump()


@router.post("/tickets", status_code=201)
async def open_ticket(data: TicketCreate, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    # Cada ticket dispara o pipeline de IA (chamadas pagas ao Gemini): limite por IP contra spam.
    public_tickets_limiter.consume(client_ip(request))
    ticket = create_ticket(db, data)
    db.commit()
    await publish_ticket(ticket.id)
    background.add_task(ai_engine.process_ticket, ticket.id)
    return {"number": ticket.number, "contact": ticket.customer_contact}


@router.post("/tickets/{number}/lookup")
def view_ticket(number: int, body: TicketLookup, request: Request, db: Session = Depends(get_db)):
    """Consulta via POST para que o contato do cliente não apareça em URLs/logs."""
    ip = client_ip(request)
    public_lookups_limiter.consume(ip)
    return _public_view(authorize_public(db, number, body.contact, ip))


@router.post("/tickets/{number}/messages", status_code=201)
async def customer_message(number: int, body: CustomerMessageCreate, request: Request, background: BackgroundTasks,
                           db: Session = Depends(get_db)):
    ip = client_ip(request)
    ticket = authorize_public(db, number, body.contact, ip)
    # Cada mensagem pode acionar a IA (Gemini é pago): limite por IP e por ticket.
    public_messages_ip_limiter.check(ip)
    public_messages_ticket_limiter.check(str(ticket.id))
    public_messages_ip_limiter.hit(ip)
    public_messages_ticket_limiter.hit(str(ticket.id))
    if ticket.status == "encerrado":
        raise HTTPException(409, "Este ticket foi encerrado. Abra um novo ticket se precisar de ajuda.")
    msg = Message(ticket_id=ticket.id, sender_type="customer", sender_name=ticket.customer_name, content=body.content)
    db.add(msg)
    ticket.updated_at = utcnow()
    human = ticket.assignee_type == "human"
    if human:
        # Atendente responsável: a IA NÃO responde automaticamente.
        ticket.status = "aguardando_atendente"
    elif ticket.status == "resolvido":
        ticket.resolved_at = None
        ticket.resolved_by = None
    if ticket.assignee_type == "fila":
        ticket.status = "aguardando_atendente"
    db.commit()
    await publish_message(msg)
    await publish_ticket(ticket.id)
    if ticket.assignee_type == "ai":
        background.add_task(ai_engine.process_ticket, ticket.id)
    return MessageOut.model_validate(msg).model_dump()
