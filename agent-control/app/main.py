"""FastAPI app exposing the agent-control HTTP API (CONTRACTS.md)."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from docker.errors import DockerException

from . import docker_manager, settings
from .docker_manager import (
    DockerUnavailableError,
    InstanceNotRunningError,
    RuntimeChatError,
)
from .schemas import (
    ChatRequest,
    ChatResponse,
    HealthResponse,
    Instance,
    InstanceKind,
    InstanceListResponse,
    StartRequest,
    StopRequest,
    StopResponse,
)

app = FastAPI(title="AEH agent-control", version=settings.VERSION)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        docker=docker_manager.docker_available(),
        version=settings.VERSION,
    )


@app.get("/instances", response_model=InstanceListResponse)
def list_instances() -> InstanceListResponse:
    try:
        return InstanceListResponse(instances=docker_manager.list_instances())
    except DockerUnavailableError:
        return InstanceListResponse(instances=[])


@app.post("/instances/start", response_model=Instance)
def start_instance(body: StartRequest) -> Instance:
    try:
        return docker_manager.start_instance(
            body.kind, body.ref_id, body.name, body.config
        )
    except DockerUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except DockerException as exc:
        raise HTTPException(status_code=500, detail=f"docker error: {exc}") from exc


@app.post("/instances/stop", response_model=StopResponse)
def stop_instance(body: StopRequest) -> StopResponse:
    try:
        docker_manager.stop_instance(body.kind, body.ref_id)
    except DockerUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except DockerException as exc:
        raise HTTPException(status_code=500, detail=f"docker error: {exc}") from exc
    return StopResponse(stopped=True)


@app.get("/instances/{kind}/{ref_id}", response_model=Instance)
def get_instance(kind: InstanceKind, ref_id: str) -> Instance:
    try:
        return docker_manager.get_instance(kind, ref_id)
    except DockerUnavailableError:
        return docker_manager.offline_instance(kind, ref_id)


@app.post("/instances/{kind}/{ref_id}/chat", response_model=ChatResponse)
def chat(kind: InstanceKind, ref_id: str, body: ChatRequest) -> ChatResponse:
    history = [turn.model_dump() for turn in body.history]
    try:
        reply = docker_manager.chat(kind, ref_id, body.message, history)
    except DockerUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except InstanceNotRunningError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except RuntimeChatError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return ChatResponse(reply=reply)
