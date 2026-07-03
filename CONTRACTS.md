# AEH POC — Shared Contracts

Two projects:

- `web/` — Next.js 15 (App Router, TypeScript, Tailwind v4, Prisma + SQLite). Control plane: UI + CRUD + proxies to agent-control.
- `agent-control/` — Python FastAPI. Execution plane: starts/stops/manages one Docker container per running agent/workflow, proxies chat into containers.

## Existing foundation (read these before writing code)

- `web/prisma/schema.prisma` — DB schema (Agent, McpServer, McpTool, AgentTool, Workflow, WorkflowAgent, ChatSession, ChatMessage). SQLite; JSON stored as strings (`params`, `definition`, `config`).
- `web/src/lib/types.ts` — all shared DTO/config types. Use these, do not redefine.
- `web/src/lib/prisma.ts` — prisma singleton (`import { prisma } from "@/lib/prisma"`).
- `web/src/lib/agent-control.ts` — server-side client for agent-control (`health`, `listInstances`, `getInstance`, `startInstance`, `stopInstance`, `chatWithInstance`, `AgentControlError`). Only import from API routes / server code.
- `web/src/lib/config-builder.ts` — `buildAgentConfig`, `buildWorkflowConfig` produce the `AEH_CONFIG` document for containers.
- `web/src/lib/utils.ts` — `cn`, `parseJson`, `timeAgo`.
- `web/src/components/ui.tsx` — `Button` (variants primary/outline/ghost/danger, sizes sm/md/icon, `loading` prop), `Card`, `CardHeader`, `CardContent`, `Badge` (tones gray/green/amber/red/blue/brand), `Label`, `Input`, `Textarea`, `Select`, `Modal`, `Spinner`, `Tabs`.
- `web/src/components/Sidebar.tsx`, `PageHeader.tsx`, `EmptyState.tsx`, `StatusBadge.tsx`, `ChatPanel.tsx` (props: `kind`, `refId`, `entityName`, `disabled`, `disabledHint`, `className`; posts to `/api/{kind}s/{refId}/chat` with `{message, sessionId}` and expects `{reply, sessionId}`).
- `web/src/app/layout.tsx` — sidebar + dark-green topbar already in place. Pages render inside `<main>` with padding; do NOT add their own outer page padding.

## UI conventions

- Light theme, brand green (`brand-*` Tailwind color, defined in globals.css), slate neutrals, `rounded-xl` cards, `shadow-sm`.
- Icons: `lucide-react`.
- Interactive pages are client components (`"use client"`) fetching `/api/*` with `fetch`; show loading via `Spinner`, empty via `EmptyState`.
- List pages poll `/api/instances` every 8s to show live Running/Offline state.
- Errors from API: `{ error: string }` — surface in a small red banner, never `alert()`.

## Web API routes (all under `web/src/app/api/`)

All handlers: `export const dynamic = "force-dynamic"`. Return `NextResponse.json`. Errors: `{ error: string }` with proper status. Catch `AgentControlError` → use its `.status`. Next 15: route params are async (`{ params }: { params: Promise<{ id: string }> }` → `await params`).

### Serialization helpers

Agent rows load with `include: { tools: { include: { tool: { include: { server: true } } } } }` and serialize to `AgentDto` (tools flattened to `McpToolDto[]`, `params` JSON-parsed). Workflow rows load with `include: { agents: { include: { agent: {...tools include} }, orderBy: { position: "asc" } } }`, serialize to `WorkflowDto` (`definition` JSON-parsed). McpServer rows include `tools`.

### Endpoints

- `GET /api/agents` → `AgentDto[]`; `POST /api/agents` body `{ name, description?, framework?, model?, instruction?, visibility?, voiceEnabled?, toolIds?: string[] }` → 201 `AgentDto`. Validate: name required, unique (409 on P2002).
- `GET/PATCH/DELETE /api/agents/[id]` — PATCH accepts same partial body; if `toolIds` present, replace AgentTool rows (deleteMany + createMany). 404 if missing.
- `POST /api/agents/[id]/start` — load agent+tools, `buildAgentConfig`, `startInstance({kind:"agent", refId:id, name, config})` → `Instance`.
- `POST /api/agents/[id]/stop` → `stopInstance("agent", id)` → `{ stopped: true }`.
- `GET /api/agents/[id]/status` → `getInstance("agent", id)` → `Instance` (agent-control returns `{status:"offline"}` when no container; if agent-control unreachable return `{ kind, ref_id: id, name: "", status: "offline" }` with 200, do NOT 503 here).
- `POST /api/agents/[id]/chat` body `{ message: string, sessionId?: string }`:
  1. find-or-create ChatSession (kind "agent", refId id; title = first 60 chars of message when creating);
  2. load last 20 ChatMessages as history (`ChatTurn[]`, oldest first, excluding current);
  3. save user message; call `chatWithInstance`; save assistant reply;
  4. → `{ reply, sessionId }`. On AgentControlError: still keep user message saved, return error status + `{ error }`.
- Workflows: same shape — `GET/POST /api/workflows` (POST body `{ name, description?, visibility?, orchestrator?: {name,model,instruction}, routes?: {label, agentId}[] }` — store definition JSON + WorkflowAgent rows with position = index), `GET/PATCH/DELETE /api/workflows/[id]` (PATCH may replace routes: update definition + WorkflowAgent rows in a transaction), `start` (uses `buildWorkflowConfig` with agentsById map loaded from route agentIds), `stop`, `status`, `chat` (kind "workflow").
- `GET /api/mcp` → `McpServerDto[]`; `POST /api/mcp` body `{ name, description?, transport?, url?, visibility?, tools?: { name, description?, serviceType?, params?: string[] }[] }` → 201.
- `GET/PATCH/DELETE /api/mcp/[id]` — PATCH: if `tools` present, replace all McpTool rows for the server (deleteMany + create) in a transaction.
- `GET /api/instances` → `Instance[]` (from `listInstances()`; if agent-control unreachable return `[]` with 200 and header `x-agent-control: offline`).
- `GET /api/system/health` → `{ web: true, agentControl: { ok: boolean, docker?: boolean, url: string } }` (never throws).

## agent-control HTTP API (Python, port 8000)

- `GET /health` → `{ "status": "ok", "docker": bool, "version": "0.1.0" }`
- `GET /instances` → `{ "instances": [Instance] }`
- `POST /instances/start` body `{ "kind": "agent"|"workflow", "ref_id": str, "name": str, "config": object }` → `Instance`. Idempotent: already running → return existing. Docker down → 503 `{ "detail": ... }`.
- `POST /instances/stop` body `{ "kind", "ref_id" }` → `{ "stopped": true }` (idempotent).
- `GET /instances/{kind}/{ref_id}` → `Instance`; no container → 200 `{ "kind", "ref_id", "name": "", "status": "offline" }`.
- `POST /instances/{kind}/{ref_id}/chat` body `{ "message": str, "history": [{"role","content"}] }` → `{ "reply": str }`. Not running → 409.

`Instance` = `{ kind, ref_id, name, status, container_id, host_port, started_at, error }`, status ∈ starting|running|stopped|error|offline.

### Container management rules

- Image `aeh-agent-runtime:latest` (env `AEH_RUNTIME_IMAGE` overrides). If missing on start → `docker build` the `agent-control/runtime/` directory automatically.
- Container name `aeh-{kind}-{ref_id}` (sanitize to `[a-zA-Z0-9_.-]`), labels: `aeh.managed=true`, `aeh.kind`, `aeh.ref_id`, `aeh.name`. State reconstructed from Docker labels on service restart (no in-memory-only state).
- Ports: container listens on 8080; publish to random host port; chat proxy targets `http://localhost:{host_port}`.
- Env into container: `AEH_CONFIG` = JSON config; pass through `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_VERSION` from the agent-control host env if set.
- Security opts on every container: `cap_drop=["ALL"]`, `security_opt=["no-new-privileges"]`, `mem_limit="512m"`, `nano_cpus=1_000_000_000`, `pids_limit=256`.
- Start flow: run detached → poll container `GET /health` up to ~20s → status running, else error (include container logs tail in `error`).
- Stop: stop (timeout 5s) + remove container.
- CORS: allow all origins (POC).

### Runtime container (`agent-control/runtime/`)

FastAPI on port 8080. Reads `AEH_CONFIG` env (JSON: `AehAgentConfig` or `AehWorkflowConfig` shape from `web/src/lib/types.ts`). Endpoints: `GET /health` → `{"status":"ok"}`; `POST /chat` `{message, history}` → `{reply}`.

LLM behavior:
- If `OPENAI_API_KEY` set → OpenAI-compatible chat completion (`OPENAI_BASE_URL` optional, model = config model unless `OPENAI_MODEL` overrides; strip `azure/` prefix from model names).
- Elif `AZURE_OPENAI_API_KEY` + `AZURE_OPENAI_ENDPOINT` → Azure OpenAI (deployment = model name after `azure/`).
- Else **mock mode**: deterministic reply, prefixed `[mock:{name}]`, echoing the instruction + message so chat is demoable without keys.
- Agent type: system prompt = instruction (+ tool list rendered as text; tools are NOT executed in POC, only described to the model).
- Workflow type: orchestrator picks a route (LLM: ask it to output only the route label given labels+agent descriptions; mock: keyword-overlap match on the label, fallback first route), then the routed agent answers; reply prefixed with `[route: {label}]`.

## Ports & env

- web: 3000. agent-control: 8000 (uvicorn). Runtime containers: 8080 internal, random host port.
- web env: `DATABASE_URL`, `AGENT_CONTROL_URL` (default http://localhost:8000).

## Code style

- TypeScript strict, no `any` unless unavoidable. 2-space indent web, 4-space Python. Python: type hints, pydantic models for request/response bodies.
