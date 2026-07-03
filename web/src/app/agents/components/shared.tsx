"use client";

// Shared bits local to the /agents pages: agent glyph, framework options,
// status helper and the MCP tool picker used by the create form + edit modal.

import { Bot, Server } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { InstanceStatus, McpServerDto } from "@/lib/types";

export const DEFAULT_MODEL = "azure/gpt-4.1";

export const FRAMEWORK_OPTIONS = [
  { value: "google-adk", label: "Google ADK" },
  { value: "langgraph", label: "LangGraph" },
  { value: "crewai", label: "CrewAI" },
  { value: "custom", label: "Custom" },
] as const;

export const VISIBILITY_OPTIONS = [
  { value: "private", label: "Private" },
  { value: "public", label: "Public" },
] as const;

export function isActiveStatus(
  status: InstanceStatus | null | undefined
): boolean {
  return status === "running" || status === "starting";
}

export function AgentGlyph({
  size = "md",
  className,
}: {
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-brand-50 ring-1 ring-brand-100",
        size === "lg" ? "h-11 w-11" : "h-9 w-9",
        className
      )}
    >
      <Bot
        className={cn("text-brand-600", size === "lg" ? "h-5 w-5" : "h-4 w-4")}
      />
    </span>
  );
}

export function ToolPicker({
  servers,
  selected,
  onChange,
}: {
  servers: McpServerDto[];
  selected: string[];
  onChange: (toolIds: string[]) => void;
}) {
  function toggle(toolId: string) {
    onChange(
      selected.includes(toolId)
        ? selected.filter((id) => id !== toolId)
        : [...selected, toolId]
    );
  }

  if (servers.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">
        No MCP servers registered yet. Add one under MCP Tools to attach tools
        to this agent.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {servers.map((server) => {
        const selectedCount = server.tools.filter((t) =>
          selected.includes(t.id)
        ).length;
        return (
          <div
            key={server.id}
            className="overflow-hidden rounded-lg border border-slate-200"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Server className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="truncate text-xs font-semibold text-slate-800">
                  {server.name}
                </span>
                {server.transport && (
                  <Badge tone="gray" className="uppercase tracking-wide">
                    {server.transport}
                  </Badge>
                )}
              </div>
              {selectedCount > 0 && (
                <span className="shrink-0 text-[11px] font-medium text-brand-700">
                  {selectedCount} selected
                </span>
              )}
            </div>
            {server.tools.length === 0 ? (
              <p className="px-4 py-3 text-xs text-slate-400">
                This server exposes no tools.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {server.tools.map((tool) => (
                  <li key={tool.id}>
                    <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 transition-colors hover:bg-brand-50/40">
                      <input
                        type="checkbox"
                        checked={selected.includes(tool.id)}
                        onChange={() => toggle(tool.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-brand-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium text-slate-800">
                          {tool.name}
                        </span>
                        {tool.description && (
                          <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                            {tool.description}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
