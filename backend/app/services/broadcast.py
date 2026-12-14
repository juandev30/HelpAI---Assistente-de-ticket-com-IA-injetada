"""Serialização + publicação em tempo real (WebSocket)."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import session_scope
from ..models import AIEvent, Message, Ticket
from ..realtime import manager
from ..schemas import AIEventOut, MessageOut, TicketOut


def ticket_out(db: Session, ticket: Ticket) -> dict:
    last = db.scalar(
        select(Message.content)
        .where(Message.ticket_id == ticket.id, Message.internal.is_(False))
        .order_by(Message.id.desc())
        .limit(1)
    )
    count = db.scalar(select(func.count(Message.id)).where(Message.ticket_id == ticket.id)) or 0
    data = TicketOut.model_validate(ticket).model_dump()
    data["last_message"] = (last or "")[:160]
    data["message_count"] = count
    return data


def public_ticket_state(ticket: Ticket) -> dict:
    return {
        "number": ticket.number,
        "status": ticket.status,
        "priority": ticket.priority,
        "assignee_type": ticket.assignee_type,
        "assignee_name": ticket.assignee_name,
        "ai_state": ticket.ai_state,
    }


async def publish_ticket(ticket_id: int) -> None:
    with session_scope() as db:
        ticket = db.get(Ticket, ticket_id)
        if not ticket:
            return
        payload = ticket_out(db, ticket)
        public = public_ticket_state(ticket)
    await manager.to_admin({"type": "ticket.updated", "ticket": payload})
    await manager.to_ticket_public(ticket_id, {"type": "ticket.updated", "ticket": public})


async def publish_message(message: Message) -> None:
    data = MessageOut.model_validate(message).model_dump()
    await manager.to_admin({"type": "message.created", "message": data})
    if not message.internal:
        await manager.to_ticket_public(message.ticket_id, {"type": "message.created", "message": data})


async def publish_event(event: AIEvent, *, updated: bool = False) -> None:
    data = AIEventOut.model_validate(event).model_dump()
    with session_scope() as db:
        row = db.execute(select(Ticket.number, Ticket.customer_name).where(Ticket.id == event.ticket_id)).first()
    if row:
        data["ticket_number"], data["customer_name"] = row
    await manager.to_admin({"type": "ai.event.updated" if updated else "ai.event", "event": data})
    # O cliente vê apenas um indicador genérico de "IA trabalhando", nunca o log interno.
    await manager.to_ticket_public(event.ticket_id, {"type": "ai.activity", "status": event.status, "kind": event.kind})
