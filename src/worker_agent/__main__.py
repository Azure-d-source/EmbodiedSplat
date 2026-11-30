"""CLI entry point for launching the Pull-Mode EmbodiedSplat Worker Agent."""

from __future__ import annotations

from src.engines import create_default_registry

from .agent import WorkerAgent
from .config import WorkerAgentSettings


def main() -> None:
    settings = WorkerAgentSettings()
    registry = create_default_registry()
    agent = WorkerAgent(settings, registry)
    agent.run_forever()


if __name__ == "__main__":
    main()
