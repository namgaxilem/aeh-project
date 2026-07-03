import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // --- MCP servers -----------------------------------------------------
  const localMcp = await prisma.mcpServer.upsert({
    where: { name: "qvotestlocal2" },
    update: {},
    create: {
      name: "qvotestlocal2",
      description: "Local test MCP server",
      transport: "http",
      url: "http://localhost:9090",
      visibility: "private",
      tools: {
        create: [
          {
            name: "search_products",
            description: "Search the product catalog index",
            serviceType: "azure-ai-search",
            params: JSON.stringify(["query", "top", "filter", "count"]),
          },
        ],
      },
    },
  });

  const remoteMcp = await prisma.mcpServer.upsert({
    where: { name: "quoitestremote1" },
    update: {},
    create: {
      name: "quoitestremote1",
      description: "Remote test MCP server",
      transport: "sse",
      url: "https://example.com/mcp",
      visibility: "public",
      tools: {
        create: [
          {
            name: "get_quote",
            description: "Fetch a quote by id",
            serviceType: "http",
            params: JSON.stringify(["quote_id"]),
          },
        ],
      },
    },
  });

  const searchTool = await prisma.mcpTool.findFirstOrThrow({
    where: { serverId: localMcp.id, name: "search_products" },
  });

  // --- Agents ----------------------------------------------------------
  const analyzer = await prisma.agent.upsert({
    where: { name: "code_requirements_analyzer_01" },
    update: {},
    create: {
      name: "code_requirements_analyzer_01",
      description:
        "Analyze coding requirements, clarify ambiguities, and propose a plan.",
      framework: "google-adk",
      model: "azure/gpt-4.1",
      instruction:
        "Analyze the user's coding task, clarify requirements, identify constraints, and propose a brief plan before coding.",
      visibility: "private",
      tools: { create: [{ toolId: searchTool.id }] },
    },
  });

  const generator = await prisma.agent.upsert({
    where: { name: "code_solution_generator_01" },
    update: {},
    create: {
      name: "code_solution_generator_01",
      description: "Generate a working code solution from an approved plan.",
      framework: "google-adk",
      model: "azure/gpt-4.1",
      instruction:
        "Given requirements and a plan, write clean, working code with brief explanations of key decisions.",
      visibility: "private",
    },
  });

  const reviewer = await prisma.agent.upsert({
    where: { name: "code_output_reviewer_01" },
    update: {},
    create: {
      name: "code_output_reviewer_01",
      description: "Review generated code for correctness and quality.",
      framework: "google-adk",
      model: "azure/gpt-4.1",
      instruction:
        "Review the provided code for correctness, edge cases, and style. Report concrete issues with suggested fixes.",
      visibility: "private",
    },
  });

  // --- Workflow ----------------------------------------------------------
  const definition = {
    orchestrator: {
      name: "orchestrator_agent",
      model: "azure/gpt-4.1",
      instruction:
        "Route the incoming request to the best branch: analysis, code generation, or code review. Answer directly if no branch fits.",
    },
    routes: [
      { label: "Analyze and Plan", agentId: analyzer.id },
      { label: "Generate Code Solution", agentId: generator.id },
      { label: "Review Code Output", agentId: reviewer.id },
    ],
  };

  await prisma.workflow.upsert({
    where: { name: "agentcoding3" },
    update: {},
    create: {
      name: "agentcoding3",
      description:
        "Coding workflow: orchestrator routes to analyzer, generator, or reviewer.",
      visibility: "private",
      definition: JSON.stringify(definition),
      agents: {
        create: [
          { agentId: analyzer.id, routeLabel: "Analyze and Plan", position: 0 },
          {
            agentId: generator.id,
            routeLabel: "Generate Code Solution",
            position: 1,
          },
          {
            agentId: reviewer.id,
            routeLabel: "Review Code Output",
            position: 2,
          },
        ],
      },
    },
  });

  console.log("Seeded:", {
    mcpServers: [localMcp.name, remoteMcp.name],
    agents: [analyzer.name, generator.name, reviewer.name],
    workflow: "agentcoding3",
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
