"use client";

import { cn } from "@/lib/utils";
import type { InstanceStatus } from "@/lib/types";

const statusStyles: Record<
  InstanceStatus,
  { dot: string; text: string; label: string }
> = {
  running: { dot: "bg-emerald-500", text: "text-emerald-700", label: "Running" },
  starting: {
    dot: "bg-amber-500 animate-pulse",
    text: "text-amber-700",
    label: "Starting",
  },
  stopped: { dot: "bg-slate-400", text: "text-slate-500", label: "Stopped" },
  error: { dot: "bg-red-500", text: "text-red-700", label: "Error" },
  offline: { dot: "bg-slate-300", text: "text-slate-400", label: "Offline" },
};

export function StatusBadge({
  status,
  className,
}: {
  status: InstanceStatus;
  className?: string;
}) {
  const style = statusStyles[status] ?? statusStyles.offline;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        style.text,
        className
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", style.dot)} />
      {style.label}
    </span>
  );
}
