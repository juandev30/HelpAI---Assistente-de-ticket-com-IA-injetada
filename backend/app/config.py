"""Configuração central lida de variáveis de ambiente (.env)."""
import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)).strip())
    except ValueError:
        return default


class Settings:
    def __init__(self) -> None:
        self.app_name = "HelpIA"
        self.restaurant_name = os.getenv("RESTAURANT_NAME", "Restaurante Central")
        # Padrão pensado APENAS para desenvolvimento local (root sem senha).
        # Em produção, use um usuário próprio do MySQL, com senha e só os privilégios do database.
        self.database_url = os.getenv(
            "DATABASE_URL", "mysql+pymysql://root:@localhost:3306/helpia?charset=utf8mb4"
        )
        # A chave fica SOMENTE no backend. Nunca é enviada ao frontend.
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        self.gemini_timeout = float(os.getenv("GEMINI_TIMEOUT", "30"))
        # Pausa entre etapas do pipeline para que a atividade seja acompanhável na UI.
        self.ai_step_delay = float(os.getenv("AI_STEP_DELAY", "0.6"))
        self.seed_on_startup = _bool("SEED_ON_STARTUP", True)
        # Autenticação da área administrativa
        self.admin_name = os.getenv("ADMIN_NAME", "Administrador").strip()
        self.admin_email = os.getenv("ADMIN_EMAIL", "").strip().lower()
        self.admin_password = os.getenv("ADMIN_PASSWORD", "")
        self.session_hours = float(os.getenv("SESSION_HOURS", "12"))
        # "*" é ignorado: a API só aceita origens listadas explicitamente.
        self.cors_origins = [
            o.strip().rstrip("/")
            for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
            if o.strip() and o.strip() != "*"
        ]
        # Documentação interativa (/docs, /redoc, /openapi.json). Desligue em produção.
        self.enable_docs = _bool("ENABLE_DOCS", True)
        # Strict-Transport-Security: ligue somente quando a API for servida via HTTPS.
        self.enable_hsts = _bool("ENABLE_HSTS", False)
        # Limites contra abuso (por IP, janela de RATE_LIMIT_WINDOW segundos). 0 desliga o limite.
        self.rate_limit_window = max(1, _int("RATE_LIMIT_WINDOW", 600))
        self.login_failures_per_ip = _int("LOGIN_FAILURES_PER_IP", 20)
        self.public_tickets_per_ip = _int("PUBLIC_TICKETS_PER_IP", 10)
        self.public_lookups_per_ip = _int("PUBLIC_LOOKUPS_PER_IP", 60)
        self.public_lookup_failures_per_ip = _int("PUBLIC_LOOKUP_FAILURES_PER_IP", 10)
        self.public_messages_per_ip = _int("PUBLIC_MESSAGES_PER_IP", 30)
        self.public_messages_per_ticket = _int("PUBLIC_MESSAGES_PER_TICKET", 15)

    @property
    def ai_mode(self) -> str:
        """'gemini' quando há chave configurada; caso contrário 'demo'."""
        return "gemini" if self.gemini_api_key else "demo"


@lru_cache
def get_settings() -> Settings:
    return Settings()
