"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bot,
  Info,
  MessageSquare,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { Badge, Button, Card, Input, Modal, Spinner } from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { cn } from "@/lib/utils";
import type { AgentDto, Instance } from "@/lib/types";
import { AgentGlyph, isActiveStatus } from "./components/shared";

type StatusFilter = "all" | "running" | "offline";

export default function AgentsPage() {
  const [agents, setAgents] = useState<AgentDto[] | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AgentDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAgents = useCallback(async () => {
    try {
      const res = await fetch("/api/agents");
      const body = (await res.json()) as AgentDto[] | { error?: string };
      if (!res.ok || !Array.isArray(body)) {
        const message =
          !Array.isArray(body) && body?.error
            ? body.error
            : "Failed to load agents";
        throw new Error(message);
      }
      setAgents(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load agents");
      setAgents((prev) => prev ?? []);
    }
  }, []);

  const loadInstances = useCallback(async () => {
    try {
      const res = await fetch("/api/instances");
      if (!res.ok) return;
      const body = (await res.json()) as Instance[];
      if (Array.isArray(body)) setInstances(body);
    } catch {
      // agent-control unreachable — keep last known state
    }
  }, []);

  useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  useEffect(() => {
    loadInstances();
    const timer = setInterval(loadInstances, 8000);
    return () => clearInterval(timer);
  }, [loadInstances]);

  const instanceFor = useCallback(
    (agentId: string): Instance | undefined =>
      instances.find((i) => i.kind === "agent" && i.ref_id === agentId),
    [instances]
  );

  const isRunning = useCallback(
    (agentId: string): boolean => isActiveStatus(instanceFor(agentId)?.status),
    [instanceFor]
  );

  const counts = useMemo(() => {
    const all = agents?.length ?? 0;
    const running = (agents ?? []).filter((a) => isRunning(a.id)).length;
    return { all, running, offline: all - running };
  }, [agents, isRunning]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (agents ?? []).filter((a) => {
      if (q && !a.name.toLowerCase().includes(q)) return false;
      if (filter === "running") return isRunning(a.id);
      if (filter === "offline") return !isRunning(a.id);
      return true;
    });
  }, [agents, filter, search, isRunning]);

  async function toggleAgent(agent: AgentDto) {
    const running = isRunning(agent.id);
    setBusyId(agent.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/agents/${agent.id}/${running ? "stop" : "start"}`,
        { method: "POST" }
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          body?.error ??
            `Failed to ${running ? "stop" : "start"} "${agent.name}"`
        );
      }
      await loadInstances();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/agents/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? "Failed to delete agent");
      }
      setDeleteTarget(null);
      await loadAgents();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete agent");
    } finally {
      setDeleting(false);
    }
  }

  const pills: { key: StatusFilter; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "running", label: "Running", count: counts.running },
    { key: "offline", label: "Offline", count: counts.offline },
  ];

  return (
    <div>
      <PageHeader
        title="Your Agents"
        description="Personalize your agents for your business"
        actions={
          <Link href="/agents/new">
            <Button>
              <Plus className="h-4 w-4" />
              Create Agent
            </Button>
          </Link>
        }
      />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            onClick={() => setError(null)}
            className="rounded p-0.5 text-red-400 hover:bg-red-100 hover:text-red-600"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {pills.map((pill) => (
            <button
              key={pill.key}
              onClick={() => setFilter(pill.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                filter === pill.key
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
              )}
            >
              {pill.label}
              <span
                className={cn(
                  "rounded-full px-1.5 text-[10px] font-semibold",
                  filter === pill.key
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-500"
                )}
              >
                {pill.count}
              </span>
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents…"
            className="pl-9"
          />
        </div>
      </div>

      {agents === null ? (
        <div className="flex h-64 items-center justify-center">
          <Spinner className="h-6 w-6" />
        </div>
      ) : agents.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No agents yet"
          description="Create your first agent to start chatting with your own AI assistant."
          action={
            <Link href="/agents/new">
              <Button>
                <Plus className="h-4 w-4" />
                Create Agent
              </Button>
            </Link>
          }
        />
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-400">
          No agents match the current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {visible.map((agent) => {
            const instance = instanceFor(agent.id);
            const running = isActiveStatus(instance?.status);
            const starting = instance?.status === "starting";
            return (
              <Card
                key={agent.id}
                className="flex flex-col overflow-hidden transition-shadow hover:shadow-md"
              >
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <AgentGlyph />
                    <Badge
                      tone={agent.visibility === "public" ? "blue" : "gray"}
                      className="capitalize"
                    >
                      {agent.visibility}
                    </Badge>
                  </div>

                  <h3
                    className="mt-3 truncate text-sm font-semibold text-slate-900"
                    title={agent.name}
                  >
                    {agent.name}
                  </h3>
                  <p className="mt-1 line-clamp-2 min-h-8 text-xs text-slate-500">
                    {agent.description || "No description"}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge tone="brand" className="max-w-40">
                      <span className="truncate">{agent.model}</span>
                    </Badge>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Wrench className="h-3 w-3" />
                      {agent.tools.length}{" "}
                      {agent.tools.length === 1 ? "tool" : "tools"}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      loading={busyId === agent.id}
                      onClick={() => toggleAgent(agent)}
                      className={cn(
                        running
                          ? "text-slate-700"
                          : "text-brand-700 hover:border-brand-300 hover:bg-brand-50"
                      )}
                    >
                      {busyId !== agent.id &&
                        (running ? (
                          <Square className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        ))}
                      {running ? "Stop" : "Start"}
                    </Button>
                    <Link href={`/agents/${agent.id}`} title="Chat">
                      <Button variant="ghost" size="icon" aria-label="Chat">
                        <MessageSquare className="h-4 w-4" />
                      </Button>
                    </Link>
                    <Link href={`/agents/${agent.id}`} title="Details">
                      <Button variant="ghost" size="icon" aria-label="Details">
                        <Info className="h-4 w-4" />
                      </Button>
                    </Link>
                    <div className="flex-1" />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete agent"
                      title="Delete"
                      onClick={() => setDeleteTarget(agent)}
                      className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div
                  className={cn(
                    "flex items-center border-t px-5 py-2.5",
                    starting
                      ? "border-amber-100 bg-amber-50/70"
                      : running
                        ? "border-emerald-100 bg-emerald-50/70"
                        : "border-slate-100 bg-slate-50"
                  )}
                >
                  {running ? (
                    <StatusBadge status={starting ? "starting" : "running"} />
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                      <span className="h-2 w-2 rounded-full bg-slate-300" />
                      Service offline
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Delete agent"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{" "}
          <span className="font-semibold text-slate-900">
            {deleteTarget?.name}
          </span>
          ? This will also remove its chat history. This action cannot be
          undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => setDeleteTarget(null)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button variant="danger" loading={deleting} onClick={confirmDelete}>
            <Trash2 className="h-4 w-4" />
            Delete agent
          </Button>
        </div>
      </Modal>
    </div>
  );
}
