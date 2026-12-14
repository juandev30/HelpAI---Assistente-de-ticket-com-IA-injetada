"""Engine e sessão do SQLAlchemy (MySQL em produção; SQLite aceito para testes)."""
import logging
from contextlib import contextmanager

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import get_settings

log = logging.getLogger("helpia.db")
settings = get_settings()


class Base(DeclarativeBase):
    pass


def _ensure_mysql_database(url: str) -> None:
    """Cria o database MySQL caso ainda não exista (facilita o primeiro uso)."""
    parsed = make_url(url)
    if not parsed.drivername.startswith("mysql") or not parsed.database:
        return
    server_url = parsed.set(database="")
    tmp = create_engine(server_url, pool_pre_ping=True)
    with tmp.connect() as conn:
        conn.execute(
            text(
                f"CREATE DATABASE IF NOT EXISTS `{parsed.database}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        )
    tmp.dispose()


def _make_engine(url: str):
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False})
    _ensure_mysql_database(url)
    return create_engine(url, pool_pre_ping=True, pool_recycle=1800)


engine = _make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope():
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def init_db() -> None:
    from . import models  # noqa: F401  (registra as tabelas)

    Base.metadata.create_all(bind=engine)
