"""Utilidades de segurança: limitador de requisições em memória, normalização de contato
e cabeçalhos HTTP de segurança.

O limitador é propositalmente simples (sem Redis/dependências): vale por processo.
Em produção com vários workers/instâncias, cada um mantém sua própria contagem —
use também um limitador no proxy reverso (nginx, Cloudflare etc.).
"""
import re
import threading
import time
from collections import deque

from fastapi import HTTPException, Request, status

_DIGITS_RE = re.compile(r"\D+")


# Contato do cliente -----------------------------------------------------------------
def normalize_contact(value: str | None) -> str:
    """Forma canônica do contato para comparação.

    - E-mail: sem espaços nas pontas e em minúsculas.
    - Telefone: só dígitos; remove o DDI 55 quando presente (ex.: +55 (11) 98888-1234 == 11988881234).
    """
    v = (value or "").strip()
    if "@" in v:
        return v.lower()
    digits = _DIGITS_RE.sub("", v)
    if len(digits) >= 12 and digits.startswith("55"):
        digits = digits[2:]
    return digits


def same_contact(a: str | None, b: str | None) -> bool:
    na, nb = normalize_contact(a), normalize_contact(b)
    return bool(na) and na == nb


# IP do cliente ----------------------------------------------------------------------
def client_ip(request: Request) -> str:
    """IP vindo da conexão. Atrás de proxy, rode o uvicorn com --proxy-headers
    (e --forwarded-allow-ips) para que este valor seja o IP real do visitante."""
    return request.client.host if request.client else "desconhecido"


# Limitador por janela deslizante ----------------------------------------------------
class RateLimiter:
    """Permite até `limit` eventos por chave a cada `window` segundos."""

    MAX_KEYS = 50_000  # proteção contra crescimento ilimitado da memória

    def __init__(self, name: str, limit: int, window: float, message: str) -> None:
        self.name = name
        self.limit = limit
        self.window = window
        self.message = message
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._last_prune = time.monotonic()

    def _recent(self, key: str, now: float) -> deque[float]:
        hits = self._hits.get(key)
        if hits is None:
            return deque()
        while hits and now - hits[0] >= self.window:
            hits.popleft()
        if not hits:
            self._hits.pop(key, None)
        return hits

    def _prune(self, now: float) -> None:
        if now - self._last_prune < self.window and len(self._hits) < self.MAX_KEYS:
            return
        self._last_prune = now
        for key in list(self._hits):
            self._recent(key, now)
        if len(self._hits) >= self.MAX_KEYS:  # situação de ataque: descarta as chaves mais antigas
            oldest = sorted(self._hits, key=lambda k: self._hits[k][-1])[: len(self._hits) // 2]
            for key in oldest:
                self._hits.pop(key, None)

    def blocked(self, key: str) -> bool:
        if self.limit <= 0:  # 0 = limitador desligado
            return False
        with self._lock:
            return len(self._recent(key, time.monotonic())) >= self.limit

    def hit(self, key: str) -> None:
        if self.limit <= 0:
            return
        with self._lock:
            now = time.monotonic()
            self._prune(now)
            self._recent(key, now)
            self._hits.setdefault(key, deque()).append(now)

    def check(self, key: str) -> None:
        """Levanta 429 se a chave já atingiu o limite."""
        if self.blocked(key):
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, self.message,
                                headers={"Retry-After": str(int(self.window))})

    def consume(self, key: str) -> None:
        """Verifica e registra um uso (para ações que sempre contam, ex.: abrir ticket)."""
        self.check(key)
        self.hit(key)

    def clear(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._hits.clear()
            else:
                self._hits.pop(key, None)


_registry: list[RateLimiter] = []


def make_limiter(name: str, limit: int, window: float, message: str) -> RateLimiter:
    limiter = RateLimiter(name, limit, window, message)
    _registry.append(limiter)
    return limiter


def reset_all_limiters() -> None:
    """Zera todos os limitadores (usado pelos testes)."""
    for limiter in _registry:
        limiter.clear()


# Cabeçalhos de segurança ------------------------------------------------------------
DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")
API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
# A interface do Swagger/ReDoc carrega JS/CSS do CDN jsdelivr.
DOCS_CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
            "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://fastapi.tiangolo.com; "
            "worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")

STATIC_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}


class SecurityHeadersMiddleware:
    """Middleware ASGI puro (não interfere em WebSockets nem em respostas em streaming)."""

    def __init__(self, app, hsts: bool = False) -> None:
        self.app = app
        self.hsts = hsts

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        csp = DOCS_CSP if path.startswith(DOCS_PATHS) else API_CSP

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {k.lower() for k, _ in headers}
                extra = dict(STATIC_SECURITY_HEADERS)
                extra["Content-Security-Policy"] = csp
                if path.startswith("/api/"):
                    # Respostas da API trazem dados pessoais/tokens: não guardar em cache.
                    extra["Cache-Control"] = "no-store"
                if self.hsts:
                    extra["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
                for name, value in extra.items():
                    if name.lower().encode() not in present:
                        headers.append((name.lower().encode(), value.encode()))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_with_headers)


# Limitadores da aplicação -------------------------------------------------------------
def _build_limiters():
    from ..config import get_settings

    s = get_settings()
    w = s.rate_limit_window
    busy = "Muitas solicitações em pouco tempo. Aguarde alguns minutos e tente novamente."
    return (
        make_limiter("login_ip", s.login_failures_per_ip, 15 * 60,
                     "Muitas tentativas de login a partir desta rede. Aguarde alguns minutos e tente novamente."),
        make_limiter("public_tickets_ip", s.public_tickets_per_ip, w,
                     "Você abriu muitos tickets em pouco tempo. Aguarde alguns minutos ou continue pelo ticket já aberto."),
        make_limiter("public_lookups_ip", s.public_lookups_per_ip, w, busy),
        make_limiter("public_lookup_failures_ip", s.public_lookup_failures_per_ip, w,
                     "Muitas consultas sem sucesso. Confira o número do ticket e o contato e tente mais tarde."),
        make_limiter("public_messages_ip", s.public_messages_per_ip, w, busy),
        make_limiter("public_messages_ticket", s.public_messages_per_ticket, w,
                     "Muitas mensagens neste ticket em pouco tempo. Aguarde a resposta antes de enviar outra."),
    )


(login_ip_limiter, public_tickets_limiter, public_lookups_limiter, public_lookup_failures_limiter,
 public_messages_ip_limiter, public_messages_ticket_limiter) = _build_limiters()
