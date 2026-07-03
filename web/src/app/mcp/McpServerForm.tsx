"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Hammer, Plus, Wrench, X } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui";
import type { McpServerDto } from "@/lib/types";
import type { FormEvent } from "react";

const PRESET_PARAMS: string[] = [
  "query",
  "skip",
  "top",
  "facets",
  "filter",
  "count",
];

interface DraftTool {
  name: string;
  description: string;
  serviceType: string;
  params: string[];
}

function serviceTone(type: string): "blue" | "brand" | "gray" {
  if (type === "azure-ai-search") return "blue";
  if (type === "http") return "brand";
  return "gray";
}

export function McpServerForm({ server }: { server?: McpServerDto }) {
  const router = useRouter();
  const isEdit = Boolean(server);

  // Server fields
  const [name, setName] = useState(server?.name ?? "");
  const [description, setDescription] = useState(server?.description ?? "");
  const [transport, setTransport] = useState(server?.transport ?? "http");
  const [url, setUrl] = useState(server?.url ?? "");
  const [visibility, setVisibility] = useState(server?.visibility ?? "private");
  const [tools, setTools] = useState<DraftTool[]>(
    server?.tools.map((t) => ({
      name: t.name,
      description: t.description,
      serviceType: t.serviceType,
      params: t.params,
    })) ?? []
  );

  // Tool builder fields
  const [serviceType, setServiceType] = useState("azure-ai-search");
  const [toolName, setToolName] = useState("");
  const [toolDescription, setToolDescription] = useState("");
  const [presetChecked, setPresetChecked] = useState<string[]>(["query"]);
  const [customParams, setCustomParams] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const togglePreset = (param: string) => {
    setPresetChecked((prev) =>
      prev.includes(param) ? prev.filter((p) => p !== param) : [...prev, param]
    );
  };

  const addTool = () => {
    const trimmed = toolName.trim();
    if (!trimmed) return;
    const params =
      serviceType === "azure-ai-search"
        ? PRESET_PARAMS.filter((p) => presetChecked.includes(p))
        : customParams
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean);
    setTools((prev) => [
      ...prev,
      {
        name: trimmed,
        description: toolDescription.trim(),
        serviceType,
        params,
      },
    ]);
    setToolName("");
    setToolDescription("");
    setPresetChecked(["query"]);
    setCustomParams("");
  };

  const removeTool = (index: number) => {
    setTools((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Server name is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        transport,
        url: url.trim(),
        visibility,
        tools: tools.map((t) => ({
          name: t.name,
          description: t.description,
          serviceType: t.serviceType,
          params: t.params,
        })),
      };
      const res = await fetch(
        isEdit && server ? `/api/mcp/${server.id}` : "/api/mcp",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `Request failed (${res.status})`);
      }
      router.push("/mcp");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left panel — server details + tool builder */}
        <div className="lg:col-span-3">
          <Card>
            <CardHeader
              title="Server configuration"
              description="Connection details for the MCP server"
            />
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="mcp-name">Server Name</Label>
                <Input
                  id="mcp-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. knowledge-search"
                />
              </div>

              <div>
                <Label htmlFor="mcp-description">Description</Label>
                <Textarea
                  id="mcp-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What does this server provide to agents?"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="mcp-transport">Transport</Label>
                  <Select
                    id="mcp-transport"
                    value={transport}
                    onChange={(e) => setTransport(e.target.value)}
                  >
                    <option value="http">http</option>
                    <option value="sse">sse</option>
                    <option value="stdio">stdio</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="mcp-visibility">Visibility</Label>
                  <Select
                    id="mcp-visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value)}
                  >
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="mcp-url">URL</Label>
                <Input
                  id="mcp-url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://my-mcp-server.example.com/mcp"
                  className="font-mono text-xs"
                />
              </div>

              {/* Tool builder sub-card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-100">
                    <Hammer className="h-3.5 w-3.5 text-brand-700" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Tool Builder
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Define the tools this server exposes
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <Label
                      htmlFor="tool-service-type"
                      className="text-[10px] uppercase tracking-wider text-slate-500"
                    >
                      Service Type
                    </Label>
                    <Select
                      id="tool-service-type"
                      value={serviceType}
                      onChange={(e) => setServiceType(e.target.value)}
                      className="bg-white"
                    >
                      <option value="azure-ai-search">azure-ai-search</option>
                      <option value="http">http</option>
                      <option value="custom">custom</option>
                    </Select>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="tool-name">Tool Name</Label>
                      <Input
                        id="tool-name"
                        value={toolName}
                        onChange={(e) => setToolName(e.target.value)}
                        placeholder="e.g. search_documents"
                        className="bg-white"
                      />
                    </div>
                    <div>
                      <Label htmlFor="tool-description">Description</Label>
                      <Input
                        id="tool-description"
                        value={toolDescription}
                        onChange={(e) => setToolDescription(e.target.value)}
                        placeholder="What does this tool do?"
                        className="bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <Label className="text-[10px] uppercase tracking-wider text-slate-500">
                      Optional Parameters
                    </Label>
                    {serviceType === "azure-ai-search" ? (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {PRESET_PARAMS.map((param) => {
                          const checked = presetChecked.includes(param);
                          return (
                            <label
                              key={param}
                              className={
                                "flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors " +
                                (checked
                                  ? "border-brand-300 bg-brand-50"
                                  : "border-slate-200 bg-white hover:border-slate-300")
                              }
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePreset(param)}
                                className="h-3.5 w-3.5 accent-brand-600"
                              />
                              <span
                                className={
                                  "font-mono text-[11px] " +
                                  (checked
                                    ? "text-brand-700"
                                    : "text-slate-600")
                                }
                              >
                                {param}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div>
                        <Input
                          value={customParams}
                          onChange={(e) => setCustomParams(e.target.value)}
                          placeholder="param1, param2, param3"
                          className="bg-white font-mono text-xs"
                        />
                        <p className="mt-1 text-[11px] text-slate-400">
                          Comma-separated list of parameter names.
                        </p>
                      </div>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-brand-200 text-brand-700 hover:border-brand-300 hover:bg-brand-50"
                    onClick={addTool}
                    disabled={!toolName.trim()}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Tool to Server
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right panel — configured tools */}
        <div className="lg:col-span-2">
          <Card className="lg:sticky lg:top-0">
            <CardHeader
              title="Configured Tools"
              description="Tools saved with this server"
              actions={
                <Badge tone={tools.length > 0 ? "green" : "gray"}>
                  {tools.length} Ready
                </Badge>
              }
            />
            <CardContent>
              {tools.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 py-10 text-center">
                  <div className="mb-2 rounded-full bg-slate-100 p-2.5">
                    <Wrench className="h-5 w-5 text-slate-400" />
                  </div>
                  <p className="text-xs font-medium text-slate-600">
                    No tools configured yet
                  </p>
                  <p className="mt-0.5 max-w-[220px] text-[11px] text-slate-400">
                    Use the tool builder on the left to add tools this server
                    exposes to agents.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {tools.map((tool, index) => (
                    <li
                      key={`${tool.name}-${index}`}
                      className="group flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3 transition-colors hover:border-brand-200 hover:bg-brand-50/30"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono text-xs font-semibold text-slate-900">
                            {tool.name}
                          </span>
                          <Badge tone={serviceTone(tool.serviceType)}>
                            {tool.serviceType}
                          </Badge>
                        </div>
                        {tool.description && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            {tool.description}
                          </p>
                        )}
                        {tool.params.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {tool.params.map((param) => (
                              <span
                                key={param}
                                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                              >
                                {param}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeTool(index)}
                        aria-label={`Remove ${tool.name}`}
                        className="shrink-0 rounded-md p-1 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push("/mcp")}
        >
          Cancel
        </Button>
        <Button type="submit" loading={submitting} disabled={!name.trim()}>
          {isEdit ? "Save Changes" : "Create Server"}
        </Button>
      </div>
    </form>
  );
}
