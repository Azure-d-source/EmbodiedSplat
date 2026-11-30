"""SQLite and PostgreSQL portable SQLAlchemy 2.0 engine factory, sessions, and probe."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from . import models as _models  # noqa: F401
from .base import Base


def create_db_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy 2.0 engine configured for SQLite or PostgreSQL."""
    url = make_url(database_url)
    if url.get_backend_name() == "sqlite":
        if url.database and url.database != ":memory:":
            Path(url.database).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
        engine = create_engine(
            database_url,
            connect_args={"check_same_thread": False},
            pool_pre_ping=True,
        )

        @event.listens_for(engine, "connect")
        def _enable_sqlite_foreign_keys(dbapi_conn: Any, _connection_record: Any) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        return engine

    return create_engine(database_url, pool_pre_ping=True)


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Create a thread-safe sessionmaker bound to the database engine."""
    return sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


def ensure_schema_initialized(engine: Engine) -> None:
    """Create metadata tables when running in auto_create_schema mode (local-demo)."""
    Base.metadata.create_all(bind=engine)


class SqlAlchemyHealthProbe:
    """DatabaseProbePort implementation backed by SQLAlchemy Engine."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def ping(self) -> bool:
        try:
            with self._engine.connect() as connection:
                connection.execute(text("SELECT 1"))
            return True
        except Exception:
            return False

    def dialect_name(self) -> str:
        return self._engine.dialect.name
