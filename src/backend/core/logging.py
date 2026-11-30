"""Structured JSON logging enriched with request_id."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime

from .request_context import get_request_id


class JsonRequestFormatter(logging.Formatter):
    """Format log records as single-line JSON with request_id correlation."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "request_id": get_request_id(),
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: str = "INFO") -> None:
    """Configure root handler with structured JSON output if not already configured."""
    root = logging.getLogger("embodiedsplat")
    root.setLevel(level.upper())
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonRequestFormatter())
        root.addHandler(handler)
    root.propagate = False
