// Server-side client for the agent-control (Python) service.
// Never import this from client components.

import type { AehConfig, ChatTurn, Instance, InstanceKind } from "./types";

const BASE_URL = process.env.AGENT_CONTROL_URL ?? "http://localhost:8000";

export class AgentControlError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "AgentControlError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new AgentControlError(
      "agent-control service is unreachable. Is it running on " +
        `${BASE_URL}?`,
      503
    );
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail =
      typeof body?.detail === "string" ? body.detail : res.statusText;
    throw new AgentControlError(detail, res.status);
  }
  return body as T;
}

export async function health(): Promise<{ status: string; docker: boolean }> {
  return request("/health");
}

export async function listInstances(): Promise<Instance[]> {
  const body = await request<{ instances: Instance[] }>("/instances");
  return body.instances;
}

export async function getInstance(
  kind: InstanceKind,
  refId: string
): Promise<Instance> {
  return request(`/instances/${kind}/${encodeURIComponent(refId)}`);
}

export async function startInstance(args: {
  kind: InstanceKind;
  refId: string;
  name: string;
  config: AehConfig;
}): Promise<Instance> {
  return request("/instances/start", {
    method: "POST",
    body: JSON.stringify({
      kind: args.kind,
      ref_id: args.refId,
      name: args.name,
      config: args.config,
    }),
  });
}

export async function stopInstance(
  kind: InstanceKind,
  refId: string
): Promise<{ stopped: boolean }> {
  return request("/instances/stop", {
    method: "POST",
    body: JSON.stringify({ kind, ref_id: refId }),
  });
}

export async function chatWithInstance(
  kind: InstanceKind,
  refId: string,
  message: string,
  history: ChatTurn[]
): Promise<{ reply: string }> {
  return request(`/instances/${kind}/${encodeURIComponent(refId)}/chat`, {
    method: "POST",
    body: JSON.stringify({ message, history }),
  });
}
