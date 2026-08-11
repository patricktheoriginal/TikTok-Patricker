import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Users, ShieldCheck, CalendarClock, Menu } from "lucide-react";
import { Accounts, Schedules } from "../api/client";

const titles: Record<string, string> = {
  "/accounts": "Accounts",
  "/upload": "Upload",
  "/schedules": "Schedules",
  "/logs": "Logs",
  "/videos": "Videos",
  "/login": "Browser login",
  "/settings": "Settings",
};

export default function Topbar({ onMenuClick }: { onMenuClick: () => void }) {
  const { pathname } = useLocation();
  const title = titles[pathname] ?? "";

  const { data: accounts } = useQuery({
    queryKey: ["accounts"],
    queryFn: Accounts.list,
    staleTime: 10_000,
  });
  const { data: schedules } = useQuery({
    queryKey: ["schedules"],
    queryFn: Schedules.list,
    staleTime: 10_000,
  });

  const total = accounts?.length ?? 0;
  const valid = accounts?.filter(a => a.has_valid_session).length ?? 0;
  const pending = schedules?.filter(s => s.status === "pending" || s.status === "running").length ?? 0;

  return (
    <header className="flex items-center justify-between border-b border-tiktok-border px-4 sm:px-8 py-4">
      <div className="flex items-center gap-3 text-sm text-tiktok-muted">
        <button className="md:hidden text-tiktok-text" onClick={onMenuClick}>
          <Menu size={20} />
        </button>
        <span className="text-white font-semibold">{title}</span>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 rounded-full border border-tiktok-border bg-tiktok-panel2 px-3 py-1 text-xs text-tiktok-muted whitespace-nowrap">
          <Users size={13} />
          {total} account{total === 1 ? "" : "s"}
        </div>
        <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-tiktok-border bg-tiktok-panel2 px-3 py-1 text-xs text-tiktok-muted whitespace-nowrap">
          <ShieldCheck size={13} className={valid > 0 ? "text-emerald-400" : ""} />
          {valid} valid
        </div>
        <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-tiktok-border bg-tiktok-panel2 px-3 py-1 text-xs text-tiktok-muted whitespace-nowrap">
          <CalendarClock size={13} className={pending > 0 ? "text-cyan-400" : ""} />
          {pending} pending
        </div>
      </div>
    </header>
  );
}
