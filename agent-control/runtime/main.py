"""AEH runtime container — serves one agent or workflow defined by AEH_CONFIG.

Single-file FastAPI app on port 8080.

Config comes from the AEH_CONFIG env var (JSON, AehAgentConfig or
AehWorkflowConfig shape from web/src/lib/types.ts).

LLM behavior:
- OPENAI_API_KEY set              -> OpenAI-compatible chat completions.
- AZURE_OPENAI_API_KEY + ENDPOINT -> Azure OpenAI (deployment = model name
                                     after the "azure/" prefix).
- otherwise                       -> deterministic mock mode, so chat is
                                     demoable without any keys.

Tools are NOT executed in this POC — they are only rendered into the system
prompt as descriptions.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

# --- config -------------------------------------------------------------

_FALLBACK_CONFIG: dict[str, Any] = {
    "type": "agent",
    "name": "unconfigured",
    "model": "mock",
    "instruction": "You are a helpful assistant.",
    "tools": [],
}


def load_config() -> dict[str, Any]:
    raw = os.environ.get("AEH_CONFIG", "")
    if not raw:
        return dict(_FALLBACK_CONFIG)
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return dict(_FALLBACK_CONFIG)
    if not isinstance(parsed, dict):
        return dict(_FALLBACK_CONFIG)
    return parsed


CONFIG: dict[str, Any] = load_config()

# --- request/response models ---------------------------------------------


class ChatTurn(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatTurn] = Field(default_factory=list)


class ChatResponse(BaseModel):
    reply: str


# --- LLM plumbing ---------------------------------------------------------

Mode = Literal["openai", "azure", "mock"]


def llm_mode() -> Mode:
    if os.environ.get("OPENAI_API_KEY"):
        return "openai"
    if os.environ.get("AZURE_OPENAI_API_KEY") and os.environ.get(
        "AZURE_OPENAI_ENDPOINT"
    ):
        return "azure"
    return "mock"


def normalize_model(model: str) -> str:
    """Strip the "azure/" prefix used by the control plane's model ids."""
    stripped = model.removeprefix("azure/").strip()
    return stripped or "gpt-4o-mini"


def _complete_openai(model: str, messages: list[dict[str, str]]) -> str:
    from openai import OpenAI

    client = OpenAI(
        api_key=os.environ["OPENAI_API_KEY"],
        base_url=os.environ.get("OPENAI_BASE_URL") or None,
    )
    chosen = os.environ.get("OPENAI_MODEL") or normalize_model(model)
    response = client.chat.completions.create(
        model=chosen,
        messages=messages,  # type: ignore[arg-type]  # plain dicts are accepted
    )
    return response.choices[0].message.content or ""


def _complete_azure(model: str, messages: list[dict[str, str]]) -> str:
    from openai import AzureOpenAI

    client = AzureOpenAI(
        api_key=os.environ["AZURE_OPENAI_API_KEY"],
        azure_endpoint=os.environ["AZURE_OPENAI_ENDPOINT"],
        api_version=os.environ.get("AZURE_OPENAI_API_VERSION", "2024-06-01"),
    )
    deployment = normalize_model(model)
    response = client.chat.completions.create(
        model=deployment,
        messages=messages,  # type: ignore[arg-type]  # plain dicts are accepted
    )
    return response.choices[0].message.content or ""


def complete(mode: Mode, model: str, messages: list[dict[str, str]]) -> str:
    if mode == "openai":
        return _complete_openai(model, messages)
    if mode == "azure":
        return _complete_azure(model, messages)
    raise RuntimeError("complete() called in mock mode")


# --- prompt composition ----------------------------------------------------


def render_tools(tools: list[dict[str, Any]]) -> str:
    lines: list[str] = []
    for tool in tools:
        name = str(tool.get("name") or "tool")
        entry = f"- {name}"
        description = str(tool.get("description") or "").strip()
        if description:
            entry += f": {description}"
        params = tool.get("params") or []
        if isinstance(params, list) and params:
            entry += f" (params: {', '.join(str(p) for p in params)})"
        server = tool.get("server") or {}
        server_name = str(server.get("name") or "").strip()
        if server_name:
            entry += f" [server: {server_name}]"
        lines.append(entry)
    return "\n".join(lines)


def agent_system_prompt(agent: dict[str, Any]) -> str:
    instruction = str(agent.get("instruction") or "").strip()
    if not instruction:
        instruction = "You are a helpful assistant."
    tools = agent.get("tools") or []
    if not isinstance(tools, list) or not tools:
        return instruction
    return (
        f"{instruction}\n\n"
        "You have access to the following tools. They cannot be invoked in "
        "this environment — reference them when explaining what you would "
        "do:\n" + render_tools(tools)
    )


def build_messages(
    system_prompt: str, history: list[ChatTurn], message: str
) -> list[dict[str, str]]:
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for turn in history:
        if turn.role in ("user", "assistant"):
            messages.append({"role": turn.role, "content": turn.content})
    messages.append({"role": "user", "content": message})
    return messages


# --- mock mode --------------------------------------------------------------


def mock_agent_reply(agent: dict[str, Any], message: str) -> str:
    name = str(agent.get("name") or "agent")
    instruction = str(agent.get("instruction") or "").strip()
    snippet = instruction[:160] + ("…" if len(instruction) > 160 else "")
    tools = agent.get("tools") or []
    tool_note = ""
    if isinstance(tools, list) and tools:
        tool_names = ", ".join(str(t.get("name") or "tool") for t in tools)
        tool_note = f" My available tools: {tool_names}."
    intro = f'Following my instruction "{snippet}", ' if snippet else ""
    return (
        f"[mock:{name}] {intro}here is my mock answer to: \"{message}\"."
        f"{tool_note} (Set OPENAI_API_KEY or AZURE_OPENAI_API_KEY + "
        "AZURE_OPENAI_ENDPOINT for real LLM replies.)"
    )


_WORD_RE = re.compile(r"[a-z0-9]+")


def _words(text: str) -> set[str]:
    return set(_WORD_RE.findall(text.lower()))


def pick_route_mock(
    message: str, routes: list[dict[str, Any]]
) -> dict[str, Any]:
    """Case-insensitive word-overlap between message and route label +
    agent name/description. Fallback: first route."""
    message_words = _words(message)
    best = routes[0]
    best_score = -1
    for route in routes:
        agent = route.get("agent") or {}
        candidate = " ".join(
            str(part or "")
            for part in (
                route.get("label"),
                agent.get("name"),
                agent.get("description"),
            )
        )
        score = len(message_words & _words(candidate))
        if score > best_score:
            best_score = score
            best = route
    return best


def pick_route_llm(
    mode: Mode,
    orchestrator: dict[str, Any],
    message: str,
    routes: list[dict[str, Any]],
) -> dict[str, Any]:
    labels = [str(route.get("label") or "") for route in routes]
    route_lines: list[str] = []
    for route in routes:
        agent = route.get("agent") or {}
        instruction = str(agent.get("instruction") or "")[:200]
        route_lines.append(
            f"- {route.get('label')}: agent \"{agent.get('name')}\" — {instruction}"
        )
    instruction_text = str(orchestrator.get("instruction") or "").strip()
    system_prompt = (
        (instruction_text + "\n\n" if instruction_text else "")
        + "You are a router. Pick the single best route for the user message. "
        "Reply with EXACTLY one of these route labels and nothing else:\n"
        + "\n".join(route_lines)
    )
    reply = complete(
        mode,
        str(orchestrator.get("model") or ""),
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": message},
        ],
    ).strip()

    lowered = reply.lower()
    for route, label in zip(routes, labels):
        if label.lower() == lowered:
            return route
    for route, label in zip(routes, labels):
        if label and label.lower() in lowered:
            return route
    return routes[0]


# --- chat handlers -----------------------------------------------------------


def run_agent(
    agent: dict[str, Any], message: str, history: list[ChatTurn]
) -> str:
    mode = llm_mode()
    if mode == "mock":
        return mock_agent_reply(agent, message)
    messages = build_messages(agent_system_prompt(agent), history, message)
    return complete(mode, str(agent.get("model") or ""), messages)


def run_workflow(message: str, history: list[ChatTurn]) -> str:
    routes = CONFIG.get("routes") or []
    if not isinstance(routes, list) or not routes:
        name = str(CONFIG.get("name") or "workflow")
        return f"[mock:{name}] This workflow has no routes configured."

    mode = llm_mode()
    orchestrator = CONFIG.get("orchestrator") or {}
    if mode == "mock":
        route = pick_route_mock(message, routes)
    else:
        route = pick_route_llm(mode, orchestrator, message, routes)

    label = str(route.get("label") or "")
    agent = route.get("agent") or {}
    reply = run_agent(agent, message, history)
    return f"[route: {label}] {reply}"


# --- app ----------------------------------------------------------------------

app = FastAPI(title="aeh-agent-runtime")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/chat", response_model=ChatResponse)
def chat(body: ChatRequest) -> ChatResponse:
    try:
        if CONFIG.get("type") == "workflow":
            reply = run_workflow(body.message, body.history)
        else:
            reply = run_agent(CONFIG, body.message, body.history)
    except Exception as exc:  # surface LLM/provider errors as a clean 502
        raise HTTPException(status_code=502, detail=f"LLM call failed: {exc}") from exc
    return ChatResponse(reply=reply)
