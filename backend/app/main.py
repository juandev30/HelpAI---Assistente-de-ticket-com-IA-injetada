"""HelpIA — API principal (FastAPI)."""
import asyncio
import json
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from .config import get_settings
from .database import init_db, session_scope
from .realtime import manager
from .routers import auth as auth_routes
from .routers import dashboard, knowledge, public, tickets
from .services.auth import ensure_initial_admin, user_from_token_standalone
from .services.security import SecurityHeadersMiddleware, public_lookup_failures_limiter
from .services.ticket_service import get_public

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("helpia")
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    ensure_initial_admin()
    log.info("Modo de IA: %s", "GEMINI (%s)" % settings.gemini_model if settings.ai_mode == "gemini" else "DEMONSTRAÇÃO (sem GEMINI_API_KEY)")
    if settings.seed_on_startup:
        from .seed import seed_if_empty

        pending = seed_if_empty()
        if pending:
            from .services.ai_engine import process_ticket

            async def run_seed_pipeline():
                for ticket_id in pending:
                    await process_ticket(ticket_id)

            asyncio.create_task(run_seed_pipeline())
    yield


WS_FIRST_MESSAGE_MAX = 2_000  # bytes/caracteres: a 1ª mensagem só carrega token ou contato
WS_ADMIN_RECHECK_SECONDS = 60  # revalida a sessão do painel periodicamente (logout/desativação)

# /docs, /redoc e /openapi.json só existem com ENABLE_DOCS=true (desligue em produção).
_docs = settings.enable_docs
app = FastAPI(title="HelpIA API", version="1.0.0", lifespan=lifespan,
              docs_url="/docs" if _docs else None, redoc_url="/redoc" if _docs else None,
              openapi_url="/openapi.json" if _docs else None)
# O token vai no cabeçalho Authorization (não em cookies), então não é preciso allow_credentials.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)
app.add_middleware(SecurityHeadersMiddleware, hsts=settings.enable_hsts)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    errors = [
        {"field": ".".join(str(p) for p in e["loc"] if p != "body"), "message": e["msg"].replace("Value error, ", "")}
        for e in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": "Dados inválidos", "errors": errors})


@app.exception_handler(SQLAlchemyError)
async def db_error_handler(request: Request, exc: SQLAlchemyError):
    # Só o tipo do erro vai para o log: a mensagem do driver pode conter SQL com dados do cliente.
    log.error("Erro de banco de dados em %s %s: %s", request.method, request.url.path, exc.__class__.__name__)
    return JSONResponse(status_code=503, content={"detail": "Banco de dados indisponível. Tente novamente."})


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception):
    """Nunca devolve stack trace ao cliente; o detalhe fica só no log do servidor."""
    log.exception("Erro inesperado em %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Erro interno. Tente novamente em instantes."})


app.include_router(auth_routes.router)
app.include_router(auth_routes.users_router)
app.include_router(dashboard.router)
app.include_router(tickets.router)
app.include_router(tickets.activity_router)
app.include_router(knowledge.router)
app.include_router(public.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "ai_mode": settings.ai_mode}


async def _first_message(ws: WebSocket) -> dict:
    text = await asyncio.wait_for(ws.receive_text(), timeout=10)
    if len(text) > WS_FIRST_MESSAGE_MAX:
        raise ValueError("primeira mensagem grande demais")
    data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("formato inválido")
    return data


@app.websocket("/ws/admin")
async def ws_admin(ws: WebSocket):
    """Canal do painel: exige {"token": "..."} como primeira mensagem."""
    await ws.accept()
    token = ""
    try:
        token = str((await _first_message(ws)).get("token", ""))
        user = user_from_token_standalone(token)
    except Exception:
        user = None
    if not user:
        await ws.close(code=4401)
        return
    await manager.connect_admin(ws)
    await ws.send_text(json.dumps({"type": "ready", "user": user.name}))
    try:
        while True:
            # Mantém a conexão (ping do cliente) e revalida a sessão: se o usuário fez logout,
            # foi desativado ou trocou a senha, o canal com dados dos clientes é encerrado.
            try:
                await asyncio.wait_for(ws.receive_text(), timeout=WS_ADMIN_RECHECK_SECONDS)
            except asyncio.TimeoutError:
                pass
            if not user_from_token_standalone(token):
                manager.disconnect(ws)
                await ws.close(code=4401)
                return
    except WebSocketDisconnect:
        manager.disconnect(ws)


@app.websocket("/ws/public/{number}")
async def ws_public(ws: WebSocket, number: int):
    """O cliente autentica enviando {"contact": "..."} como primeira mensagem (nada sensível na URL)."""
    await ws.accept()
    ip = ws.client.host if ws.client else "desconhecido"
    if public_lookup_failures_limiter.blocked(ip):
        await ws.close(code=4404)  # mesmo código de "não encontrado": o frontend não insiste
        return
    try:
        first = await _first_message(ws)
        with session_scope() as db:
            ticket_id = get_public(db, number, str(first.get("contact", ""))).id
    except HTTPException:
        public_lookup_failures_limiter.hit(ip)  # contato errado conta como tentativa falha
        await ws.close(code=4404)
        return
    except Exception:
        await ws.close(code=4404)
        return
    await manager.connect_public(ws, ticket_id)
    await ws.send_text(json.dumps({"type": "ready"}))
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(ws)
