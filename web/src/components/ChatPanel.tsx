"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui";
import type { InstanceKind } from "@/lib/types";

interface Message {
  role: "user" | "assistant";
  content: string;
}

export function ChatPanel({
  kind,
  refId,
  entityName,
  disabled,
  disabledHint,
  className,
}: {
  kind: InstanceKind;
  refId: string;
  entityName: string;
  disabled?: boolean;
  disabledHint?: string;
  className?: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, sending]);

  async function send() {
    const message = input.trim();
    if (!message || sending || disabled) return;

    setInput("");
    setError(null);
    setMessages((prev) => [...prev, { role: "user", content: message }]);
    setSending(true);

    try {
      const res = await fetch(`/api/${kind}s/${refId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, sessionId }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error ?? "Chat request failed");
      }
      setSessionId(body.sessionId ?? null);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: body.reply ?? "" },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chat request failed");
      setMessages((prev) => prev.slice(0, -1));
      setInput(message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={cn(
        "flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm",
        className
      )}
    >
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <MessageSquare className="h-4 w-4 text-brand-600" />
        <span className="text-sm font-semibold text-slate-900">Chat</span>
        <span className="truncate text-xs text-slate-400">· {entityName}</span>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
        style={{ minHeight: 260, maxHeight: 420 }}
      >
        {disabled ? (
          <div className="flex h-full min-h-52 flex-col items-center justify-center text-center">
            <MessageSquare className="mb-2 h-6 w-6 text-slate-300" />
            <p className="text-sm text-slate-400">
              {disabledHint ?? `Start the ${kind} to chat.`}
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-52 flex-col items-center justify-center text-center">
            <p className="text-sm text-slate-400">
              Send a message to {entityName}.
            </p>
          </div>
        ) : (
          messages.map((msg, i) => (
            <div
              key={i}
              className={cn(
                "flex",
                msg.role === "user" ? "justify-end" : "justify-start"
              )}
            >
              <div
                className={cn(
                  "max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm",
                  msg.role === "user"
                    ? "rounded-br-sm bg-brand-600 text-white"
                    : "rounded-bl-sm bg-slate-100 text-slate-800"
                )}
              >
                {msg.content}
              </div>
            </div>
          ))
        )}
        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Spinner className="h-3.5 w-3.5" />
            thinking…
          </div>
        )}
      </div>

      {error && (
        <div className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-600">
          {error}
        </div>
      )}

      <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={disabled ? "Chat unavailable" : "Type a message…"}
          disabled={disabled || sending}
          className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50"
        />
        <button
          onClick={send}
          disabled={disabled || sending || !input.trim()}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
