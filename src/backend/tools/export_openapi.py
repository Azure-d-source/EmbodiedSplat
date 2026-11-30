"""Export OpenAPI 3.1 schema for frontend TypeScript type generation."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from ..main import create_app


def build_openapi_schema() -> dict[str, Any]:
    """Build the OpenAPI schema dictionary from the FastAPI application."""
    app = create_app()
    schema: dict[str, Any] = app.openapi()
    return schema


def main() -> None:
    parser = argparse.ArgumentParser(description="Export EmbodiedSplat v2 OpenAPI JSON")
    parser.add_argument("--output", type=Path, default=None, help="Optional output file path")
    args = parser.parse_args()
    payload = json.dumps(build_openapi_schema(), indent=2, ensure_ascii=False)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    else:
        print(payload)


if __name__ == "__main__":
    main()
