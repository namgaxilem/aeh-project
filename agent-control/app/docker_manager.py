"""All Docker interaction for the agent-control service.

Docker itself is the source of truth: containers are discovered by the
``aeh.managed=true`` label on every call, so the service survives restarts
with no in-memory registry.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any

import docker
import httpx
from docker.errors import APIError, DockerException, ImageNotFound, NotFound
from docker.models.containers import Container

from . import settings
from .schemas import Instance, InstanceKind

MANAGED_LABEL = "aeh.managed"
KIND_LABEL = "aeh.kind"
REF_ID_LABEL = "aeh.ref_id"
NAME_LABEL = "aeh.name"

_NAME_SANITIZE_RE = re.compile(r"[^a-zA-Z0-9_.-]")
_ZERO_TIME_PREFIX = "0001-"


class DockerUnavailableError(RuntimeError):
    """Raised when the Docker daemon cannot be reached."""

    def __init__(self, message: str = settings.DOCKER_UNREACHABLE_MESSAGE) -> None:
        super().__init__(message)


class InstanceNotRunningError(RuntimeError):
    """Raised when chat targets an instance without a running container."""


class RuntimeChatError(RuntimeError):
    """Raised when the runtime container fails to answer a chat request."""


_cached_client: docker.DockerClient | None = None


def _client() -> docker.DockerClient:
    """Return a pinged Docker client, or raise DockerUnavailableError."""
    global _cached_client
    if _cached_client is not None:
        try:
            _cached_client.ping()
            return _cached_client
        except (DockerException, APIError):
            _cached_client = None
    try:
        client = docker.from_env()
        client.ping()
    except (DockerException, APIError) as exc:
        raise DockerUnavailableError() from exc
    _cached_client = client
    return client


def docker_available() -> bool:
    try:
        _client()
        return True
    except DockerUnavailableError:
        return False


def container_name(kind: str, ref_id: str) -> str:
    return _NAME_SANITIZE_RE.sub("-", f"aeh-{kind}-{ref_id}")


def offline_instance(kind: InstanceKind, ref_id: str) -> Instance:
    return Instance(kind=kind, ref_id=ref_id, name="", status="offline")


# --- container -> Instance mapping -------------------------------------


def _map_status(docker_status: str, state: dict[str, Any]) -> str:
    if docker_status == "running":
        return "running"
    if docker_status in ("created", "restarting"):
        return "starting"
    if docker_status == "exited":
        exit_code = int(state.get("ExitCode") or 0)
        return "error" if exit_code != 0 else "stopped"
    if docker_status == "dead":
        return "error"
    return "stopped"


def _host_port(attrs: dict[str, Any]) -> int | None:
    ports = (attrs.get("NetworkSettings") or {}).get("Ports") or {}
    bindings = ports.get(f"{settings.CONTAINER_PORT}/tcp") or []
    for binding in bindings:
        raw = binding.get("HostPort")
        if raw:
            try:
                return int(raw)
            except ValueError:
                continue
    return None


def _to_instance(container: Container) -> Instance:
    labels = container.labels or {}
    attrs = container.attrs or {}
    state: dict[str, Any] = attrs.get("State") or {}
    status = _map_status(container.status, state)

    started_at = state.get("StartedAt")
    if not started_at or str(started_at).startswith(_ZERO_TIME_PREFIX):
        started_at = None

    kind = labels.get(KIND_LABEL, "agent")
    if kind not in ("agent", "workflow"):
        kind = "agent"

    error: str | None = None
    if status == "error":
        error = f"container exited with code {state.get('ExitCode')}"

    return Instance(
        kind=kind,  # type: ignore[arg-type]  # validated above
        ref_id=labels.get(REF_ID_LABEL, ""),
        name=labels.get(NAME_LABEL, ""),
        status=status,  # type: ignore[arg-type]  # _map_status is closed
        container_id=container.id,
        host_port=_host_port(attrs),
        started_at=started_at,
        error=error,
    )


# --- discovery ----------------------------------------------------------


def list_instances() -> list[Instance]:
    client = _client()
    containers = client.containers.list(
        all=True, filters={"label": f"{MANAGED_LABEL}=true"}
    )
    return [_to_instance(c) for c in containers]


def find_container(kind: str, ref_id: str) -> Container | None:
    client = _client()
    containers = client.containers.list(
        all=True,
        filters={
            "label": [
                f"{MANAGED_LABEL}=true",
                f"{KIND_LABEL}={kind}",
                f"{REF_ID_LABEL}={ref_id}",
            ]
        },
    )
    return containers[0] if containers else None


def get_instance(kind: InstanceKind, ref_id: str) -> Instance:
    container = find_container(kind, ref_id)
    if container is None:
        return offline_instance(kind, ref_id)
    return _to_instance(container)


# --- image build --------------------------------------------------------


def _ensure_image(client: docker.DockerClient) -> None:
    try:
        client.images.get(settings.RUNTIME_IMAGE)
        return
    except ImageNotFound:
        pass
    print(
        f"[agent-control] image {settings.RUNTIME_IMAGE} missing — "
        f"building from {settings.RUNTIME_DIR} ...",
        flush=True,
    )
    _, logs = client.images.build(
        path=str(settings.RUNTIME_DIR),
        tag=settings.RUNTIME_IMAGE,
        rm=True,
    )
    for chunk in logs:
        if isinstance(chunk, dict):
            line = str(chunk.get("stream") or "").rstrip()
            if line:
                print(f"[build] {line}", flush=True)
    print(f"[agent-control] image {settings.RUNTIME_IMAGE} built.", flush=True)


# --- start / stop -------------------------------------------------------


def _logs_tail(container: Container) -> str:
    try:
        raw = container.logs(tail=100)
    except (DockerException, APIError):
        return ""
    text = raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else str(raw)
    return text[-settings.LOG_TAIL_CHARS :]


def _failed_instance(
    container: Container, kind: InstanceKind, ref_id: str, name: str, reason: str
) -> Instance:
    tail = _logs_tail(container)
    error = f"{reason}\n--- container logs ---\n{tail}".strip() if tail else reason
    try:
        container.reload()
        instance = _to_instance(container)
    except (DockerException, APIError):
        instance = Instance(kind=kind, ref_id=ref_id, name=name, status="error")
    instance.status = "error"
    instance.error = error
    return instance


def _wait_for_host_port(container: Container) -> int | None:
    deadline = time.monotonic() + settings.PORT_PUBLISH_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        try:
            container.reload()
        except (DockerException, APIError):
            return None
        port = _host_port(container.attrs or {})
        if port is not None:
            return port
        time.sleep(0.2)
    return None


def _wait_healthy(host_port: int) -> bool:
    url = f"http://localhost:{host_port}/health"
    deadline = time.monotonic() + settings.HEALTH_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        try:
            if httpx.get(url, timeout=2.0).status_code == 200:
                return True
        except httpx.HTTPError:
            pass
        time.sleep(settings.HEALTH_POLL_INTERVAL_SECONDS)
    return False


def start_instance(
    kind: InstanceKind, ref_id: str, name: str, config: dict[str, Any]
) -> Instance:
    client = _client()

    existing = find_container(kind, ref_id)
    if existing is not None:
        if existing.status == "running":
            return _to_instance(existing)
        # Exited / created / dead — remove and recreate fresh.
        try:
            existing.remove(force=True)
        except NotFound:
            pass

    _ensure_image(client)

    environment = settings.passthrough_env()
    environment["AEH_CONFIG"] = json.dumps(config)

    container = client.containers.run(
        settings.RUNTIME_IMAGE,
        name=container_name(kind, ref_id),
        detach=True,
        labels={
            MANAGED_LABEL: "true",
            KIND_LABEL: kind,
            REF_ID_LABEL: ref_id,
            NAME_LABEL: name,
        },
        environment=environment,
        ports={f"{settings.CONTAINER_PORT}/tcp": None},
        cap_drop=["ALL"],
        security_opt=["no-new-privileges"],
        mem_limit="512m",
        nano_cpus=1_000_000_000,
        pids_limit=256,
    )

    host_port = _wait_for_host_port(container)
    if host_port is None:
        return _failed_instance(
            container, kind, ref_id, name, "container did not publish a host port"
        )

    if not _wait_healthy(host_port):
        return _failed_instance(
            container,
            kind,
            ref_id,
            name,
            "container did not become healthy within "
            f"{settings.HEALTH_TIMEOUT_SECONDS:.0f}s",
        )

    container.reload()
    instance = _to_instance(container)
    instance.status = "running"
    return instance


def stop_instance(kind: InstanceKind, ref_id: str) -> None:
    """Stop and remove the container. Idempotent — missing container is fine."""
    container = find_container(kind, ref_id)
    if container is None:
        return
    try:
        container.stop(timeout=settings.STOP_TIMEOUT_SECONDS)
    except NotFound:
        return
    except APIError:
        pass  # already stopped or stopping — removal below still applies
    try:
        container.remove(force=True)
    except NotFound:
        pass


# --- chat proxy ----------------------------------------------------------


def chat(
    kind: InstanceKind, ref_id: str, message: str, history: list[dict[str, str]]
) -> str:
    container = find_container(kind, ref_id)
    if container is None or container.status != "running":
        raise InstanceNotRunningError(
            f"{kind} {ref_id} has no running container — start it first."
        )

    host_port = _host_port(container.attrs or {})
    if host_port is None:
        raise InstanceNotRunningError(
            f"{kind} {ref_id} container has no published port — restart it."
        )

    url = f"http://localhost:{host_port}/chat"
    try:
        response = httpx.post(
            url,
            json={"message": message, "history": history},
            timeout=settings.CHAT_TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as exc:
        raise RuntimeChatError(f"runtime container unreachable: {exc}") from exc

    if response.status_code != 200:
        detail = response.text[:500]
        raise RuntimeChatError(
            f"runtime container returned {response.status_code}: {detail}"
        )

    body = response.json()
    reply = body.get("reply")
    if not isinstance(reply, str):
        raise RuntimeChatError("runtime container returned a malformed reply")
    return reply
