import type { Metadata } from "next";
import { Sidebar } from "@/components/Sidebar";
import "./globals.css";

export const metadata: Metadata = {
  title: "AEH — AI Experience Hub",
  description: "Manage AI agents, workflows and MCP tools",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="flex h-screen overflow-hidden">
          <Sidebar />
          <div className="flex flex-1 flex-col overflow-hidden">
            <header className="flex h-14 shrink-0 items-center justify-between bg-brand-800 px-6">
              <span className="text-sm font-semibold text-white">
                AEH · AI Experience Hub
              </span>
              <input
                placeholder="Search resources, services, and docs"
                className="h-8 w-72 rounded-md border border-brand-600 bg-brand-700/60 px-3 text-xs text-white placeholder:text-brand-200 focus:bg-white focus:text-slate-900 focus:outline-none"
              />
            </header>
            <main className="flex-1 overflow-y-auto px-8 py-6">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
