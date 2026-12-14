"""Schemas Pydantic (validação de entrada e serialização de saída)."""
import json
import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator

from .models import PRIORITIES, SUBJECTS, TICKET_STATUSES

Status = Literal["novo", "em_analise_ia", "aguardando_cliente", "aguardando_atendente", "resolvido", "encerrado"]
Priority = Literal["baixa", "media", "alta", "urgente"]

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^\+?[\d\s().-]{8,20}$")

assert set(TICKET_STATUSES) == set(Status.__args__)  # mantém domínio sincronizado
assert set(PRIORITIES) == set(Priority.__args__)


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# Tickets -----------------------------------------------------------------------
class TicketCreate(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    customer_contact: str = Field(min_length=5, max_length=160)
    subject: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=5, max_length=4000)
    order_number: str | None = Field(default=None, max_length=40)

    @field_validator("customer_name", "subject", "description")
    @classmethod
    def strip_text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("campo obrigatório")
        return v

    @field_validator("customer_contact")
    @classmethod
    def valid_contact(cls, v: str) -> str:
        v = v.strip()
        is_email = bool(EMAIL_RE.match(v))
        is_phone = bool(PHONE_RE.match(v)) and 8 <= sum(c.isdigit() for c in v) <= 15
        if not (is_email or is_phone):
            raise ValueError("informe um e-mail ou telefone válido")
        return v.lower() if is_email else v

    @field_validator("order_number")
    @classmethod
    def clean_order(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip().upper().lstrip("#")
        return v or None


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    internal: bool = False
    agent_name: str | None = Field(default=None, max_length=120)

    @field_validator("content")
    @classmethod
    def strip_content(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("a mensagem não pode ser vazia")
        return v


class CustomerMessageCreate(BaseModel):
    contact: str = Field(min_length=5, max_length=160)
    content: str = Field(min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def strip_content(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("a mensagem não pode ser vazia")
        return v


class TicketLookup(BaseModel):
    contact: str = Field(min_length=5, max_length=160)


class TicketUpdate(BaseModel):
    status: Status | None = None
    priority: Priority | None = None
    agent_name: str | None = Field(default=None, max_length=120)


class MessageOut(ORM):
    id: int
    ticket_id: int
    sender_type: str
    sender_name: str
    content: str
    ai_mode: str | None
    internal: bool
    created_at: datetime

    @field_serializer("created_at")
    def ser_dt(self, v):
        return _iso(v)


class AIEventOut(ORM):
    id: int
    ticket_id: int
    run_id: str
    kind: str
    title: str
    detail: str | None
    tool: str | None
    status: str
    data: dict | list | None = None
    ai_mode: str | None
    created_at: datetime

    @field_validator("data", mode="before")
    @classmethod
    def parse_data(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except ValueError:
                return {"raw": v}
        return v

    @field_serializer("created_at")
    def ser_dt(self, v):
        return _iso(v)


class TicketOut(ORM):
    id: int
    number: int
    customer_name: str
    customer_contact: str
    subject: str
    description: str
    order_number: str | None
    category: str | None
    priority: str
    status: str
    assignee_type: str
    assignee_name: str | None
    ai_state: str
    ai_mode: str | None
    ai_summary: str | None
    ai_result: str | None
    escalated: bool
    escalation_reason: str | None
    resolved_by: str | None
    is_demo_seed: bool
    created_at: datetime
    updated_at: datetime
    first_response_at: datetime | None
    resolved_at: datetime | None
    last_message: str | None = None
    message_count: int = 0

    @field_serializer("created_at", "updated_at", "first_response_at", "resolved_at")
    def ser_dt(self, v):
        return _iso(v)


class TicketDetail(TicketOut):
    messages: list[MessageOut] = []
    events: list[AIEventOut] = []


class PublicTicket(BaseModel):
    """Visão do cliente: sem eventos internos, notas internas ou dados de outros clientes."""

    number: int
    customer_name: str
    subject: str
    status: str
    priority: str
    assignee_type: str
    assignee_name: str | None
    created_at: str | None
    updated_at: str | None
    messages: list[MessageOut]


# Base de conhecimento ------------------------------------------------------------
class KnowledgeIn(BaseModel):
    category: str = Field(min_length=2, max_length=40)
    title: str = Field(min_length=3, max_length=200)
    content: str = Field(min_length=5, max_length=8000)
    tags: str = Field(default="", max_length=300)
    active: bool = True


class KnowledgeOut(ORM):
    id: int
    category: str
    title: str
    content: str
    tags: str
    active: bool
    updated_at: datetime

    @field_serializer("updated_at")
    def ser_dt(self, v):
        return _iso(v)


class MenuItemIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    category: str = Field(min_length=2, max_length=60)
    description: str = Field(default="", max_length=1000)
    price: float = Field(gt=0, lt=10000)
    vegetarian: bool = False
    vegan: bool = False
    available: bool = True


class MenuItemOut(ORM, MenuItemIn):
    id: int


class OrderOut(ORM):
    id: int
    code: str
    customer_name: str
    customer_contact: str
    items: list | str
    total: float
    status: str
    courier: str | None
    estimated_minutes: int
    notes: str | None
    created_at: datetime

    @field_validator("items", mode="before")
    @classmethod
    def parse_items(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except ValueError:
                return []
        return v

    @field_serializer("created_at")
    def ser_dt(self, v):
        return _iso(v)


class OrderStatusUpdate(BaseModel):
    status: Literal["recebido", "em_preparo", "saiu_para_entrega", "entregue", "cancelado"]


SUBJECT_OPTIONS = SUBJECTS


# Autenticação --------------------------------------------------------------------
Role = Literal["admin", "agente"]


def _norm_email(v: str) -> str:
    v = v.strip().lower()
    if not EMAIL_RE.match(v):
        raise ValueError("informe um e-mail válido")
    return v


COMMON_PASSWORDS = {
    "password1", "password123", "senha123", "senha1234", "senha12345", "admin123", "admin1234", "admin12345",
    "abc12345", "abcd1234", "qwerty123", "qwerty12", "1234abcd", "12345678a", "a12345678", "mudar123", "trocar123",
    "helpia123", "helpia2024", "helpia2025", "helpia2026", "restaurante1", "teste123", "teste1234",
}


def _strong_password(v: str) -> str:
    if len(v) < 8:
        raise ValueError("a senha deve ter pelo menos 8 caracteres")
    if not (any(c.isalpha() for c in v) and any(c.isdigit() for c in v)):
        raise ValueError("use letras e números na senha")
    if v.lower() in COMMON_PASSWORDS:
        raise ValueError("esta senha é muito comum; escolha outra")
    return v


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=160)
    password: str = Field(min_length=1, max_length=200)

    @field_validator("email")
    @classmethod
    def norm(cls, v: str) -> str:
        return v.strip().lower()


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)

    _v = field_validator("new_password")(classmethod(lambda cls, v: _strong_password(v)))


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=160)
    password: str = Field(min_length=8, max_length=200)
    role: Role = "agente"

    _e = field_validator("email")(classmethod(lambda cls, v: _norm_email(v)))
    _p = field_validator("password")(classmethod(lambda cls, v: _strong_password(v)))
    _n = field_validator("name")(classmethod(lambda cls, v: v.strip()))


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    role: Role | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=200)

    @field_validator("password")
    @classmethod
    def pw(cls, v):
        return _strong_password(v) if v else v


class UserOut(ORM):
    id: int
    name: str
    email: str
    role: str
    active: bool
    created_at: datetime
    last_login_at: datetime | None

    @field_serializer("created_at", "last_login_at")
    def ser_dt(self, v):
        return _iso(v)
