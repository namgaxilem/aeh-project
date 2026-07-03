"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Home,
  Network,
  Plug,
  Settings,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "General",
    items: [{ label: "Dashboard", href: "/", icon: Home }],
  },
  {
    title: "Agentic",
    items: [
      { label: "Agents", href: "/agents", icon: Bot },
      { label: "Workflows", href: "/workflows", icon: WorkflowIcon },
    ],
  },
  {
    title: "Tools",
    items: [{ label: "MCP", href: "/mcp", icon: Plug }],
  },
  {
    title: "Others",
    items: [{ label: "Settings", href: "/settings", icon: Settings }],
  },
];

export function Sidebar() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex h-14 items-center gap-2 border-b border-slate-100 px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
          <Network className="h-4 w-4" />
        </div>
        <div>
          <div className="text-sm font-bold leading-tight text-slate-900">
            AEH
          </div>
          <div className="text-[10px] leading-tight text-slate-500">
            AI Experience Hub
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {sections.map((section) => (
          <div key={section.title} className="mb-5">
            <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {section.title}
            </div>
            {section.items.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "mb-0.5 flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-brand-50 text-brand-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  )}
                >
                  <item.icon
                    className={cn(
                      "h-4 w-4",
                      active ? "text-brand-600" : "text-slate-400"
                    )}
                  />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-100 px-4 py-3 text-[10px] text-slate-400">
        AEH POC · local dev
      </div>
    </aside>
  );
}
