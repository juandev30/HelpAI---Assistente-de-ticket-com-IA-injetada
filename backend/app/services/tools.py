"""Ferramentas que a IA pode executar. Todas leem dados reais do banco.

A IA nunca inventa preços, pedidos ou políticas: tudo o que ela usa para responder
vem destas funções.
"""
import json
import re
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import KnowledgeItem, Message, MenuItem, Order, Ticket, utcnow
from .security import normalize_contact, same_contact
from .text_utils import brl, tokens

ORDER_CODE_RE = re.compile(r"\b(RC)[-\s]?(\d{3,6})\b", re.IGNORECASE)

ORDER_STATUS_LABEL = {
    "recebido": "Recebido pela cozinha",
    "em_preparo": "Em preparo",
    "saiu_para_entrega": "Saiu para entrega",
    "entregue": "Entregue",
    "cancelado": "Cancelado",
}

# Mapeia categoria do ticket -> categorias da base de conhecimento mais relevantes
CATEGORY_KB_HINTS = {
    "atraso_pedido": ["preparo", "entrega"],
    "cardapio": ["cardapio", "faq"],
    "pedido_errado": ["politica"],
    "reembolso": ["politica"],
    "cancelamento": ["politica"],
    "horario": ["horario"],
    "entrega": ["entrega", "taxas"],
    "pagamento": ["pagamento", "faq"],
}


def extract_order_code(text: str) -> str | None:
    m = ORDER_CODE_RE.search(text or "")
    if not m:
        return None
    return f"{m.group(1).upper()}-{m.group(2)}"


def _order_to_dict(order: Order, now: datetime | None = None) -> dict:
    now = now or utcnow()
    elapsed = max(0, int((now - order.created_at).total_seconds() // 60))
    return {
        "codigo": order.code,
        "cliente": order.customer_name,
        "itens": json.loads(order.items),
        "total": brl(order.total),
        "status": order.status,
        "status_legivel": ORDER_STATUS_LABEL.get(order.status, order.status),
        "entregador": order.courier,
        "tempo_estimado_min": order.estimated_minutes,
        "minutos_desde_pedido": elapsed,
        "minutos_de_atraso": max(0, elapsed - order.estimated_minutes),
        "observacoes": order.notes,
    }


def consultar_pedido(db: Session, *, code: str | None, contact: str | None) -> dict | None:
    """Localiza o pedido pelo código; se não houver, pelo contato do cliente (mais recente).

    Segurança: os dados do pedido só são devolvidos se o contato do pedido for o MESMO
    contato do ticket. Coincidir só o nome não basta (nomes se repetem e são fáceis de
    adivinhar), senão um cliente poderia ver pedidos de outra pessoa citando o código.
    """
    order = None
    if code:
        order = db.scalar(select(Order).where(Order.code == code.upper()))
    if order is None and contact:
        order = db.scalar(
            select(Order).where(Order.customer_contact == contact).order_by(Order.created_at.desc())
        )
        if order is None and "@" not in contact and normalize_contact(contact):
            # Telefone salvo em outro formato, ex.: "(11) 98888-1234" x "11988881234"
            wanted = normalize_contact(contact)
            recent = db.scalars(select(Order).order_by(Order.created_at.desc()).limit(1000))
            order = next((o for o in recent if normalize_contact(o.customer_contact) == wanted), None)
    if order is None:
        return None
    if not same_contact(order.customer_contact, contact):
        return {"codigo": order.code, "acesso_negado": True}
    return _order_to_dict(order)


def buscar_cardapio(db: Session, query: str, *, only_vegetarian: bool = False, only_vegan: bool = False) -> list[dict]:
    stmt = select(MenuItem).where(MenuItem.available.is_(True))
    if only_vegan:
        stmt = stmt.where(MenuItem.vegan.is_(True))
    elif only_vegetarian:
        stmt = stmt.where(MenuItem.vegetarian.is_(True))
    items = list(db.scalars(stmt.order_by(MenuItem.category, MenuItem.name)))
    if not only_vegetarian and not only_vegan:
        q = set(tokens(query))
        scored = []
        for it in items:
            hay = set(tokens(f"{it.name} {it.category} {it.description}"))
            score = len(q & hay)
            if score:
                scored.append((score, it))
        if scored:
            scored.sort(key=lambda x: -x[0])
            items = [it for _, it in scored[:8]]
        else:
            items = items[:12]
    return [
        {
            "nome": it.name,
            "categoria": it.category,
            "descricao": it.description,
            "preco": brl(it.price),
            "vegetariano": it.vegetarian,
            "vegano": it.vegan,
        }
        for it in items
    ]


def buscar_base_conhecimento(db: Session, query: str, category: str | None = None, limit: int = 3) -> list[dict]:
    items = list(db.scalars(select(KnowledgeItem).where(KnowledgeItem.active.is_(True))))
    q = set(tokens(query))
    hints = CATEGORY_KB_HINTS.get(category or "", [])
    scored = []
    for it in items:
        hay = set(tokens(f"{it.title} {it.tags} {it.content}"))
        title_tags = set(tokens(f"{it.title} {it.tags}"))
        score = len(q & hay) + 2 * len(q & title_tags)
        if it.category in hints:
            score += 3
        if score > 0:
            scored.append((score, it))
    scored.sort(key=lambda x: -x[0])
    return [
        {"id": it.id, "titulo": it.title, "categoria": it.category, "conteudo": it.content, "relevancia": s}
        for s, it in scored[:limit]
        if s >= 2
    ]


def registrar_reclamacao(db: Session, ticket: Ticket, resumo: str) -> Message:
    note = Message(
        ticket_id=ticket.id,
        sender_type="system",
        sender_name="HelpIA · Registro",
        content=f"Reclamação registrada automaticamente: {resumo}",
        internal=True,
    )
    db.add(note)
    db.flush()
    return note
