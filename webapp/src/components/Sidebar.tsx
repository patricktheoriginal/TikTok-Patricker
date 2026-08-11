import { NavLink } from "react-router-dom";
import { Users, UploadCloud, Calendar, Film, LogIn, ScrollText, Settings as SettingsIcon, X, FileEdit } from "lucide-react";
import clsx from "clsx";

const items = [
  { to: "/accounts", label: "Accounts", icon: Users },
  { to: "/upload", label: "Upload", icon: UploadCloud },
  { to: "/drafts", label: "Drafts", icon: FileEdit },
  { to: "/schedules", label: "Schedules", icon: Calendar },
  { to: "/logs", label: "Logs", icon: ScrollText },
  { to: "/videos", label: "Videos", icon: Film },
  { to: "/login", label: "Browser login", icon: LogIn },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

export default function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden animate-[fadeIn_0.15s_ease-out]"
          onClick={onClose}
        />
      )}
      <aside
        className={clsx(
          "w-64 shrink-0 border-r border-tiktok-border bg-tiktok-panel min-h-screen",
          "fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-out",
          "md:static md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="p-6 border-b border-tiktok-border flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white drop-shadow-glitch">
              Tiktok Patricker
            </h1>
            <p className="text-xs text-tiktok-muted mt-1">Local control panel</p>
          </div>
          <button className="md:hidden text-tiktok-muted hover:text-white" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <nav className="p-3 space-y-1">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={onClose}
              className={({ isActive }) =>
                clsx(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors relative",
                  isActive
                    ? "bg-brand-500/15 text-white"
                    : "text-tiktok-muted hover:bg-white/5 hover:text-white",
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r bg-gradient-to-b from-cyan-500 to-brand-500" />
                  )}
                  <Icon size={18} className={isActive ? "text-brand-500" : ""} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
