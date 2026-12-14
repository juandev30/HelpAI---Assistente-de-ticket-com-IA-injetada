"""Modelos do banco de dados."""
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    """Datetime UTC sem tzinfo (compatível com DATETIME do MySQL)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


# Valores de domínio -----------------------------------------------------------
TICKET_STATUSES = [
    "novo",
    "em_analise_ia",
    "aguardando_cliente",
    "aguardando_atendente",
    "resolvido",
    "encerrado",
]
PRIORITIES = ["baixa", "media", "alta", "urgente"]
CATEGORIES = [
    "atraso_pedido",
    "cardapio",
    "pedido_errado",
    "reembolso",
    "cancelamento",
    "horario",
    "entrega",
    "pagamento",
    "reclamacao",
    "elogio",
    "outro",
]
SUBJECTS = [
    "Pedido atrasado",
    "Dúvida sobre cardápio",
    "Pedido errado ou incompleto",
    "Reembolso",
    "Cancelamento",
    "Entrega e taxas",
    "Pagamento",
    "Horário de funcionamento",
    "Reclamação",
    "Elogio",
    "Outro",
]


class Ticket(Base):
    __tablename__ = "tickets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    number: Mapped[int] = mapped_column(Integer, unique=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    customer_contact: Mapped[str] = mapped_column(String(160), index=True)
    subject: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text)
    order_number: Mapped[str | None] = mapped_column(String(40), nullable=True)

    category: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    priority: Mapped[str] = mapped_column(String(20), default="media", index=True)
    status: Mapped[str] = mapped_column(String(30), default="novo", index=True)

    # Quem está com o ticket: "ai" ou "human"
    assignee_type: Mapped[str] = mapped_column(String(10), default="ai")
    assignee_name: Mapped[str | None] = mapped_column(String(120), nullable=True)

    # Estado do agente de IA para o painel: idle | processing | responded | waiting_human | paused | error
    ai_state: Mapped[str] = mapped_column(String(20), default="idle")
    ai_mode: Mapped[str | None] = mapped_column(String(10), nullable=True)  # gemini | demo
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_result: Mapped[str | None] = mapped_column(Text, nullable=True)
    escalated: Mapped[bool] = mapped_column(Boolean, default=False)
    escalation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    resolved_by: Mapped[str | None] = mapped_column(String(10), nullable=True)  # ai | human
    is_demo_seed: Mapped[bool] = mapped_column(Boolean, default=False)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
    first_response_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    messages: Mapped[list["Message"]] = relationship(
        back_populates="ticket", cascade="all, delete-orphan", order_by="Message.id"
    )
    events: Mapped[list["AIEvent"]] = relationship(
        back_populates="ticket", cascade="all, delete-orphan", order_by="AIEvent.id"
    )


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id", ondelete="CASCADE"), index=True)
    sender_type: Mapped[str] = mapped_column(String(10))  # customer | ai | agent | system
    sender_name: Mapped[str] = mapped_column(String(120))
    content: Mapped[str] = mapped_column(Text)
    ai_mode: Mapped[str | None] = mapped_column(String(10), nullable=True)
    internal: Mapped[bool] = mapped_column(Boolean, default=False)  # nota interna (não vai ao cliente)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    ticket: Mapped[Ticket] = relationship(back_populates="messages")


class AIEvent(Base):
    """Log de atividade da IA: eventos, ferramentas, resultados e justificativas resumidas."""

    __tablename__ = "ai_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id", ondelete="CASCADE"), index=True)
    run_id: Mapped[str] = mapped_column(String(40), index=True)
    kind: Mapped[str] = mapped_column(String(30))  # received | analyzing | classified | tool | kb | generating | sent | escalated | resolved | error | human | info
    title: Mapped[str] = mapped_column(String(200))
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    tool: Mapped[str | None] = mapped_column(String(60), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="done")  # running | done | error | info
    data: Mapped[str | None] = mapped_column(Text, nullable=True)  # JSON
    ai_mode: Mapped[str | None] = mapped_column(String(10), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)

    ticket: Mapped[Ticket] = relationship(back_populates="events")


class KnowledgeItem(Base):
    __tablename__ = "knowledge_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category: Mapped[str] = mapped_column(String(40), index=True)  # horario | taxas | politica | faq | preparo | geral
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    tags: Mapped[str] = mapped_column(String(300), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class MenuItem(Base):
    __tablename__ = "menu_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(60))
    description: Mapped[str] = mapped_column(Text, default="")
    price: Mapped[float] = mapped_column(Float)
    vegetarian: Mapped[bool] = mapped_column(Boolean, default=False)
    vegan: Mapped[bool] = mapped_column(Boolean, default=False)
    available: Mapped[bool] = mapped_column(Boolean, default=True)


class Order(Base):
    """Sistema de pedidos simulado do restaurante (fonte de verdade para a IA)."""

    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    customer_contact: Mapped[str] = mapped_column(String(160), index=True)
    items: Mapped[str] = mapped_column(Text)  # JSON: [{"name","qty","price"}]
    total: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(30))  # recebido | em_preparo | saiu_para_entrega | entregue | cancelado
    courier: Mapped[str | None] = mapped_column(String(120), nullable=True)
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=45)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


# Autenticação ------------------------------------------------------------------
ROLES = ["admin", "agente"]


class User(Base):
    """Pessoa autorizada a acessar a área administrativa."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(10), default="agente")  # admin | agente
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AuthSession(Base):
    """Sessão de login. Guardamos só o hash do token (o token em si fica no navegador)."""

    __tablename__ = "auth_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)

    user: Mapped[User] = relationship()
