// Serialization helpers + shared logic for the web API routes.
// Server-side only: never import from client components.

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import type {
  Agent,
  McpServer,
  McpTool,
  Workflow,
  WorkflowAgent,
} from "@prisma/client";
import { prisma } from "./prisma";
import { AgentControlError, chatWithInstance } from "./agent-control";
import { parseJson } from "./utils";
import type {
  AgentDto,
  ChatTurn,
  Instance,
  InstanceKind,
  McpServerDto,
  McpToolDto,
  Visibility,
  WorkflowDefinition,
  WorkflowDto,
  WorkflowRoute,
} from "./types";

// --- shared prisma include constants ----------------------------------

export const agentInclude = {
  tools: { include: { tool: { include: { server: true } } } },
} satisfies Prisma.AgentInclude;

export const workflowInclude = {
  agents: {
    include: { agent: { include: agentInclude } },
    orderBy: { position: "asc" },
  },
} satisfies Prisma.WorkflowInclude;

export const mcpServerInclude = {
  tools: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.McpServerInclude;

// --- row shapes matching the includes above ----------------------------

export type ToolWithServer = McpTool & { server: McpServer };
export type AgentWithTools = Agent & { tools: { tool: ToolWithServer }[] };
export type WorkflowWithAgents = Workflow & {
  agents: (WorkflowAgent & { agent: AgentWithTools })[];
};
export type McpServerWithTools = McpServer & { tools: McpTool[] };

// --- serializers -------------------------------------------------------

export function toMcpToolDto(tool: McpTool & { server?: McpServer }): McpToolDto {
  return {
    id: tool.id,
    serverId: tool.serverId,
    name: tool.name,
    description: tool.description,
    serviceType: tool.serviceType,
    params: parseJson<string[]>(tool.params, []),
    server: tool.server
      ? {
          id: tool.server.id,
          name: tool.server.name,
          transport: tool.server.transport,
          url: tool.server.url,
        }
      : undefined,
  };
}

export function toAgentDto(agent: AgentWithTools): AgentDto {
  return {
    id: agent.id,
    name: agent.name,
    description: agent.description,
    framework: agent.framework,
    model: agent.model,
    instruction: agent.instruction,
    visibility: normalizeVisibility(agent.visibility),
    voiceEnabled: agent.voiceEnabled,
    tools: agent.tools.map(({ tool }) => toMcpToolDto(tool)),
    createdAt: agent.createdAt.toISOString(),
    updatedAt: agent.updatedAt.toISOString(),
  };
}

export function toWorkflowDto(workflow: WorkflowWithAgents): WorkflowDto {
  return {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    visibility: normalizeVisibility(workflow.visibility),
    definition: parseWorkflowDefinition(workflow.definition),
    agents: workflow.agents.map((row) => ({
      agent: toAgentDto(row.agent),
      routeLabel: row.routeLabel,
      position: row.position,
    })),
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
  };
}

export function toMcpServerDto(server: McpServerWithTools): McpServerDto {
  return {
    id: server.id,
    name: server.name,
    transport: server.transport,
    url: server.url,
    description: server.description,
    visibility: normalizeVisibility(server.visibility),
    tools: server.tools.map((tool) => toMcpToolDto(tool)),
    createdAt: server.createdAt.toISOString(),
    updatedAt: server.updatedAt.toISOString(),
  };
}

// --- workflow definition helpers ----------------------------------------

export const DEFAULT_ORCHESTRATOR: WorkflowDefinition["orchestrator"] = {
  name: "orchestrator",
  model: "azure/gpt-4.1",
  instruction: "Route the request to the best branch.",
};

export function parseWorkflowDefinition(raw: string): WorkflowDefinition {
  const parsed = parseJson<Partial<WorkflowDefinition>>(raw, {});
  return {
    orchestrator: parsed.orchestrator ?? { ...DEFAULT_ORCHESTRATOR },
    routes: Array.isArray(parsed.routes) ? parsed.routes : [],
  };
}

export function mergeOrchestrator(
  base: WorkflowDefinition["orchestrator"],
  patch?: { name?: string; model?: string; instruction?: string }
): WorkflowDefinition["orchestrator"] {
  const p = patch ?? {};
  return {
    name: isNonEmptyString(p.name) ? p.name.trim() : base.name,
    model: isNonEmptyString(p.model) ? p.model.trim() : base.model,
    instruction:
      typeof p.instruction === "string" ? p.instruction : base.instruction,
  };
}

export function sanitizeRoutes(
  routes: { label?: string; agentId?: string }[] | undefined
): WorkflowRoute[] {
  if (!Array.isArray(routes)) return [];
  return routes.flatMap((route) => {
    if (!route || !isNonEmptyString(route.label) || !isNonEmptyString(route.agentId)) {
      return [];
    }
    return [{ label: route.label.trim(), agentId: route.agentId }];
  });
}

/** WorkflowAgent rows from routes; deduped on agentId (composite PK). */
export function toWorkflowAgentRows(
  routes: WorkflowRoute[]
): { agentId: string; routeLabel: string; position: number }[] {
  const rows: { agentId: string; routeLabel: string; position: number }[] = [];
  const seen = new Set<string>();
  routes.forEach((route, index) => {
    if (seen.has(route.agentId)) return;
    seen.add(route.agentId);
    rows.push({ agentId: route.agentId, routeLabel: route.label, position: index });
  });
  return rows;
}

// --- request body shapes (shared between list + [id] routes) ------------

export interface AgentBody {
  name: string;
  description?: string;
  framework?: string;
  model?: string;
  instruction?: string;
  visibility?: string;
  voiceEnabled?: boolean;
  toolIds?: string[];
}

export interface WorkflowBody {
  name: string;
  description?: string;
  visibility?: string;
  orchestrator?: { name?: string; model?: string; instruction?: string };
  routes?: { label?: string; agentId?: string }[];
}

export interface McpToolBody {
  name: string;
  description?: string;
  serviceType?: string;
  params?: string[];
}

export interface McpServerBody {
  name: string;
  description?: string;
  transport?: string;
  url?: string;
  visibility?: string;
  tools?: McpToolBody[];
}

// --- small route utilities ----------------------------------------------

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function normalizeVisibility(value: unknown): Visibility {
  return value === "public" ? "public" : "private";
}

export function dedupeStrings(values: string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((v) => isNonEmptyString(v)))];
}

export async function readJsonBody<T>(req: Request): Promise<Partial<T>> {
  try {
    const parsed = (await req.json()) as unknown;
    if (parsed && typeof parsed === "object") return parsed as Partial<T>;
    return {};
  } catch {
    return {};
  }
}

export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export function offlineInstance(kind: InstanceKind, refId: string): Instance {
  return { kind, ref_id: refId, name: "", status: "offline" };
}

/** Map known errors to `{ error }` responses with the right status. */
export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof AgentControlError) {
    return jsonError(err.message, err.status);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return jsonError("A record with that name already exists.", 409);
    }
    if (err.code === "P2025") {
      return jsonError("Record not found.", 404);
    }
    if (err.code === "P2003") {
      return jsonError("A referenced record does not exist.", 400);
    }
  }
  console.error("[api]", err);
  return jsonError(
    err instanceof Error ? err.message : "Internal server error",
    500
  );
}

// --- shared chat flow (agents + workflows) --------------------------------

export async function handleChat(
  kind: InstanceKind,
  refId: string,
  req: Request
): Promise<NextResponse> {
  const body = await readJsonBody<{ message: string; sessionId?: string }>(req);
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return jsonError("Message is required.", 400);

  // 1. Find-or-create the chat session for this entity.
  let session =
    typeof body.sessionId === "string" && body.sessionId
      ? await prisma.chatSession.findUnique({ where: { id: body.sessionId } })
      : null;
  if (!session || session.kind !== kind || session.refId !== refId) {
    session = await prisma.chatSession.create({
      data: { kind, refId, title: message.slice(0, 60) },
    });
  }

  // 2. Last 20 messages as history (oldest first, excludes current message).
  const recent = await prisma.chatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const history: ChatTurn[] = recent
    .reverse()
    .map((m) => ({ role: m.role as ChatTurn["role"], content: m.content }));

  // 3. Persist the user message before calling the instance.
  await prisma.chatMessage.create({
    data: { sessionId: session.id, role: "user", content: message },
  });

  // 4. Chat with the running instance; persist the assistant reply.
  try {
    const { reply } = await chatWithInstance(kind, refId, message, history);
    await prisma.chatMessage.create({
      data: { sessionId: session.id, role: "assistant", content: reply },
    });
    return NextResponse.json({ reply, sessionId: session.id });
  } catch (err) {
    // User message stays saved; surface the error with its status.
    return handleRouteError(err);
  }
}
