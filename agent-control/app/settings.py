"""Environment-driven configuration for the agent-control service."""

from __future__ import annotations

import os
from pathlib import Path

VERSION: str = "0.1.0"

# Image used for runtime containers; auto-built from RUNTIME_DIR when missing.
RUNTIME_IMAGE: str = os.environ.get("AEH_RUNTIME_IMAGE", "aeh-agent-runtime:latest")

# agent-control/app/settings.py -> agent-control/runtime/
RUNTIME_DIR: Path = Path(__file__).resolve().parent.parent / "runtime"

# Host env vars forwarded into runtime containers when set (LLM credentials).
PASSTHROUGH_ENV_VARS: tuple[str, ...] = (
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "OPENAI_MODEL",
    "AZURE_OPENAI_API_KEY",
    "AZURE_OPENAI_ENDPOINT",
    "AZURE_OPENAI_API_VERSION",
)

CONTAINER_PORT: int = 8080
HEALTH_TIMEOUT_SECONDS: float = 20.0
HEALTH_POLL_INTERVAL_SECONDS: float = 0.5
PORT_PUBLISH_TIMEOUT_SECONDS: float = 5.0
CHAT_TIMEOUT_SECONDS: float = 110.0
STOP_TIMEOUT_SECONDS: int = 5
LOG_TAIL_CHARS: int = 2000

DOCKER_UNREACHABLE_MESSAGE: str = (
    "Docker daemon unreachable — start Docker Desktop."
)


def passthrough_env() -> dict[str, str]:
    """Return the host env vars that should be forwarded into containers."""
    env: dict[str, str] = {}
    for key in PASSTHROUGH_ENV_VARS:
        value = os.environ.get(key)
        if value:
            env[key] = value
    return env
