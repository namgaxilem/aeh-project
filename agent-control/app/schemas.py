"""Pydantic models mirroring the shapes defined in CONTRACTS.md."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

InstanceKind = Literal["agent", "workflow"]
InstanceStatus = Literal["starting", "running", "stopped", "error", "offline"]


class Instance(BaseModel):
    kind: InstanceKind
    ref_id: str
    name: str
    status: InstanceStatus
    container_id: str | None = None
    host_port: int | None = None
    started_at: str | None = None
    error: str | None = None


class HealthResponse(BaseModel):
    status: str = "ok"
    docker: bool
    version: str


class InstanceListResponse(BaseModel):
    instances: list[Instance]


class StartRequest(BaseModel):
    kind: InstanceKind
    ref_id: str
    name: str
    config: dict[str, Any]


class StopRequest(BaseModel):
    kind: InstanceKind
    ref_id: str


class StopResponse(BaseModel):
    stopped: bool = True


class ChatTurn(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatTurn] = Field(default_factory=list)


class ChatResponse(BaseModel):
    reply: str
