// Builds the AEH_CONFIG document handed to a runtime container from DB rows.

import type { Agent, McpServer, McpTool } from "@prisma/client";
import type {
  AehAgentConfig,
  AehToolConfig,
  AehWorkflowConfig,
  WorkflowDefinition,
} from "./types";
import { parseJson } from "./utils";

type ToolWithServer = McpTool & { server: McpServer };
type AgentWithTools = Agent & { tools: { tool: ToolWithServer }[] };

function toToolConfig(tool: ToolWithServer): AehToolConfig {
  return {
    name: tool.name,
    description: tool.description,
    serviceType: tool.serviceType,
    params: parseJson<string[]>(tool.params, []),
    server: {
      name: tool.server.name,
      url: tool.server.url,
      transport: tool.server.transport,
    },
  };
}

export function buildAgentConfig(agent: AgentWithTools): AehAgentConfig {
  return {
    type: "agent",
    name: agent.name,
    model: agent.model,
    instruction: agent.instruction,
    tools: agent.tools.map(({ tool }) => toToolConfig(tool)),
  };
}

export function buildWorkflowConfig(
  workflow: { name: string; definition: string },
  agentsById: Map<string, AgentWithTools>
): AehWorkflowConfig {
  const definition = parseJson<WorkflowDefinition>(workflow.definition, {
    orchestrator: {
      name: "orchestrator",
      model: "azure/gpt-4.1",
      instruction: "Route the request to the best branch.",
    },
    routes: [],
  });

  const routes = definition.routes.flatMap((route) => {
    const agent = agentsById.get(route.agentId);
    if (!agent) return [];
    const { type: _type, ...agentConfig } = buildAgentConfig(agent);
    return [{ label: route.label, agent: agentConfig }];
  });

  return {
    type: "workflow",
    name: workflow.name,
    orchestrator: definition.orchestrator,
    routes,
  };
}
