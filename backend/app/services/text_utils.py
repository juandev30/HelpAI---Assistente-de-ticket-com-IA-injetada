import re
import unicodedata

STOPWORDS = {
    "a", "o", "e", "de", "do", "da", "dos", "das", "em", "no", "na", "nos", "nas", "um", "uma",
    "para", "por", "com", "que", "se", "me", "meu", "minha", "eu", "voces", "vcs", "tem", "ter",
    "ja", "faz", "mais", "muito", "esta", "estao", "ser", "sao", "qual", "quais", "como", "ao",
    "os", "as", "isso", "esse", "essa", "ola", "oi", "bom", "boa", "dia", "tarde", "noite", "pra",
}


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c))
    return text.lower()


def tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", normalize(text)) if t not in STOPWORDS and len(t) > 1]


def contains_any(text: str, terms: list[str]) -> bool:
    norm = normalize(text)
    return any(normalize(t) in norm for t in terms)


def brl(value: float) -> str:
    return f"R$ {value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
