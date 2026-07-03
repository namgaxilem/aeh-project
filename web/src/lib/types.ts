// Shared API payload types between web pages, API routes and agent-control.

export type Visibility = "private" | "public";
export type InstanceKind = "agent" | "workflow";
export type InstanceStatus =
  | "starting"
  | "running"
  | "stopped"
  | "error"
  | "offline";

export interface McpToolDto {
  id: string;
  serverId: string;
  name: string;
  description: string;
  serviceType: string; // "azure-ai-search" | "http" | "custom"
  params: string[];
  server?: McpServerSummary;
}

export interface McpServerSummary {
  id: string;
  name: string;
  transport: string;
  url: string;
}

export interface McpServerDto extends McpServerSummary {
  description: string;
  visibility: Visibility;
  tools: McpToolDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentDto {
  id: string;
  name: string;
  description: string;
  framework: string;
  model: string;
  instruction: string;
  visibility: Visibility;
  voiceEnabled: boolean;
  tools: McpToolDto[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRoute {
  label: string;
  agentId: string;
}

export interface WorkflowDefinition {
  orchestrator: { name: string; model: string; instruction: string };
  routes: WorkflowRoute[];
}

export interface WorkflowAgentDto {
  agent: AgentDto;
  routeLabel: string;
  position: number;
}

export interface WorkflowDto {
  id: string;
  name: string;
  description: string;
  visibility: Visibility;
  definition: WorkflowDefinition;
  agents: WorkflowAgentDto[];
  createdAt: string;
  updatedAt: string;
}

// --- agent-control ----------------------------------------------------

export interface Instance {
  kind: InstanceKind;
  ref_id: string;
  name: string;
  status: InstanceStatus;
  container_id?: string | null;
  host_port?: number | null;
  started_at?: string | null;
  error?: string | null;
}

export interface ChatTurn {
  role: "user" | "assistant" | "system";
  content: string;
}

// Config document handed to a runtime container as AEH_CONFIG.
export interface AehToolConfig {
  name: string;
  description: string;
  serviceType: string;
  params: string[];
  server: { name: string; url: string; transport: string };
}

export interface AehAgentConfig {
  type: "agent";
  name: string;
  model: string;
  instruction: string;
  tools: AehToolConfig[];
}

export interface AehWorkflowConfig {
  type: "workflow";
  name: string;
  orchestrator: { name: string; model: string; instruction: string };
  routes: { label: string; agent: Omit<AehAgentConfig, "type"> }[];
}

export type AehConfig = AehAgentConfig | AehWorkflowConfig;
