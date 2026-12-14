"""Regras de negócio de tickets compartilhadas entre as rotas admin e públicas."""
import json

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import AIEvent, Message, Ticket, utcnow
from ..schemas import TicketCreate
from .security import same_contact

FIRST_NUMBER = 1001


def next_number(db: Session) -> int:
    current = db.scalar(select(func.max(Ticket.number)))
    return (current or FIRST_NUMBER - 1) + 1


def create_ticket(db: Session, data: TicketCreate, *, is_demo_seed: bool = False) -> Ticket:
    ticket = Ticket(
        number=next_number(db),
        customer_name=data.customer_name,
        customer_contact=data.customer_contact,
        subject=data.subject,
        description=data.description,
        order_number=data.order_number,
        status="novo",
        priority="media",
        assignee_type="ai",
        ai_state="idle",
        is_demo_seed=is_demo_seed,
    )
    db.add(ticket)
    db.flush()
    db.add(Message(ticket_id=ticket.id, sender_type="customer", sender_name=data.customer_name, content=data.description))
    db.flush()
    return ticket


def get_by_number(db: Session, number: int) -> Ticket:
    ticket = db.scalar(select(Ticket).where(Ticket.number == number))
    if not ticket:
        raise HTTPException(status_code=404, detail=f"Ticket #{number} não encontrado")
    return ticket


def get_public(db: Session, number: int, contact: str) -> Ticket:
    """Cliente só acessa o ticket informando o mesmo contato usado na abertura."""
    ticket = db.scalar(select(Ticket).where(Ticket.number == number))
    # Mesma resposta para "ticket inexistente" e "contato errado": não revela quais números existem.
    if not ticket or not same_contact(ticket.customer_contact, contact):
        raise HTTPException(status_code=404, detail="Ticket não encontrado para este contato")
    return ticket


def log_human_event(db: Session, ticket: Ticket, title: str, detail: str | None = None) -> AIEvent:
    ev = AIEvent(ticket_id=ticket.id, run_id="human", kind="human", title=title, detail=detail, status="info",
                 data=json.dumps({"assignee": ticket.assignee_name}, ensure_ascii=False))
    db.add(ev)
    db.flush()
    return ev


def assign_human(db: Session, ticket: Ticket, agent_name: str) -> AIEvent | None:
    if ticket.assignee_type == "human" and ticket.assignee_name == agent_name:
        return None
    previous = ticket.assignee_name if ticket.assignee_type == "human" else None
    ticket.assignee_type = "human"
    ticket.assignee_name = agent_name
    ticket.ai_state = "paused"
    if ticket.status in ("novo", "em_analise_ia", "resolvido"):
        ticket.status = "aguardando_atendente"
    detail = "A IA não enviará respostas automáticas enquanto um humano for o responsável."
    if previous:
        detail = f"Transferido de {previous}. " + detail
    return log_human_event(db, ticket, f"{agent_name} assumiu o atendimento — IA pausada", detail)


def mark_resolved(ticket: Ticket, by: str) -> None:
    ticket.status = "resolvido"
    if not ticket.resolved_at:
        ticket.resolved_at = utcnow()
    ticket.resolved_by = ticket.resolved_by or by
