"""Classificação por regras.

Serve a dois propósitos:
1. Classificador completo no MODO DEMONSTRAÇÃO (sem chave do Gemini).
2. Camada de segurança no modo Gemini: regras de transferência obrigatória
   (reembolso, pedido de humano, reclamação grave) são aplicadas SEMPRE,
   independentemente do que o modelo responder.
"""
from dataclasses import dataclass, field

from .text_utils import contains_any, normalize

REFUND_TERMS = ["reembolso", "dinheiro de volta", "estorno", "estornar", "devolver o dinheiro", "devolucao do valor", "ressarcimento"]
HUMAN_TERMS = ["atendente", "humano", "falar com alguem", "falar com uma pessoa", "pessoa real", "gerente", "responsavel"]
SERIOUS_TERMS = ["intoxica", "passei mal", "passou mal", "reacao alergica", "crise alergica", "tive alergia", "barata", "inseto", "cabelo na", "procon", "processo", "advogado", "vigilancia sanitaria", "nojo", "estragad", "podre", "hospital"]
WRONG_ORDER_TERMS = ["errado", "diferente do que pedi", "veio outro", "nao era o que pedi", "trocado", "faltou", "faltando", "incompleto", "veio sem"]
DELAY_TERMS = ["atrasado", "atraso", "demorando", "demora", "nao chegou", "ainda nao chegou", "cade meu pedido", "onde esta meu pedido", "esperando ha", "ja faz"]
CANCEL_TERMS = ["cancelar", "cancelamento", "cancela"]
MENU_TERMS = ["cardapio", "vegetarian", "vegan", "opcoes", "opcao", "prato", "pratos", "preco", "quanto custa", "valor do", "sem gluten", "sobremesa", "bebida", "hamburguer", "pizza", "salada", "lanche", "menu"]
HOURS_TERMS = ["horario", "que horas", "abre", "fecha", "funcionamento", "aberto", "domingo", "feriado"]
DELIVERY_TERMS = ["taxa de entrega", "taxa", "entregam", "frete", "bairro", "raio de entrega", "area de entrega"]
PAYMENT_TERMS = ["pagamento", "pix", "cartao", "pagar", "troco", "vale refeicao", "vale-refeicao"]
PRAISE_TERMS = ["parabens", "delicioso", "adorei", "excelente", "maravilhos", "muito bom", "otimo atendimento"]
THANKS_TERMS = ["obrigad", "valeu", "agradeco", "perfeito", "resolvido", "tudo certo"]

SUBJECT_TO_CATEGORY = {
    "pedido atrasado": "atraso_pedido",
    "duvida sobre cardapio": "cardapio",
    "pedido errado ou incompleto": "pedido_errado",
    "reembolso": "reembolso",
    "cancelamento": "cancelamento",
    "entrega e taxas": "entrega",
    "pagamento": "pagamento",
    "horario de funcionamento": "horario",
    "reclamacao": "reclamacao",
    "elogio": "elogio",
}

CATEGORY_LABELS = {
    "atraso_pedido": "Atraso de pedido",
    "cardapio": "Dúvida sobre cardápio",
    "pedido_errado": "Pedido errado",
    "reembolso": "Solicitação de reembolso",
    "cancelamento": "Cancelamento",
    "horario": "Horário de funcionamento",
    "entrega": "Entrega e taxas",
    "pagamento": "Pagamento",
    "reclamacao": "Reclamação",
    "elogio": "Elogio",
    "outro": "Outro assunto",
}

BASE_PRIORITY = {
    "reembolso": "alta",
    "pedido_errado": "alta",
    "reclamacao": "alta",
    "atraso_pedido": "media",
    "cancelamento": "media",
    "pagamento": "media",
    "cardapio": "baixa",
    "horario": "baixa",
    "entrega": "baixa",
    "elogio": "baixa",
    "outro": "media",
}


@dataclass
class Classification:
    category: str
    priority: str
    summary: str
    wants_human: bool = False
    serious_complaint: bool = False
    refund_request: bool = False
    is_thanks: bool = False
    vegetarian_query: bool = False
    signals: list[str] = field(default_factory=list)
    source: str = "regras"


def detect_safety_flags(text: str) -> dict:
    """Sinais que SEMPRE obrigam transferência para humano."""
    return {
        "refund_request": contains_any(text, REFUND_TERMS),
        "wants_human": contains_any(text, HUMAN_TERMS),
        "serious_complaint": contains_any(text, SERIOUS_TERMS),
    }


def classify_rules(text: str, subject: str = "", previous_category: str | None = None) -> Classification:
    norm = normalize(text)
    flags = detect_safety_flags(text)
    signals = [k for k, v in flags.items() if v]
    is_thanks = contains_any(text, THANKS_TERMS) and len(norm) < 80

    if flags["refund_request"]:
        category = "reembolso"
    elif flags["serious_complaint"]:
        category = "reclamacao"
    elif contains_any(text, WRONG_ORDER_TERMS):
        category = "pedido_errado"
    elif contains_any(text, CANCEL_TERMS):
        category = "cancelamento"
    elif contains_any(text, DELAY_TERMS):
        category = "atraso_pedido"
    elif contains_any(text, PAYMENT_TERMS):
        category = "pagamento"
    elif contains_any(text, DELIVERY_TERMS):
        category = "entrega"
    elif contains_any(text, HOURS_TERMS):
        category = "horario"
    elif contains_any(text, MENU_TERMS):
        category = "cardapio"
    elif contains_any(text, PRAISE_TERMS):
        category = "elogio"
    else:
        category = SUBJECT_TO_CATEGORY.get(normalize(subject).strip(), None) or previous_category or "outro"

    priority = "urgente" if flags["serious_complaint"] else BASE_PRIORITY.get(category, "media")
    vegetarian = contains_any(text, ["vegetarian", "vegan", "sem carne"])
    summary = f"{CATEGORY_LABELS.get(category, category)} — {text.strip()[:140]}"
    return Classification(
        category=category,
        priority=priority,
        summary=summary,
        wants_human=flags["wants_human"],
        serious_complaint=flags["serious_complaint"],
        refund_request=flags["refund_request"],
        is_thanks=is_thanks,
        vegetarian_query=vegetarian,
        signals=signals,
    )
