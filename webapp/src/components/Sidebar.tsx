import { NavLink } from "react-router-dom";
import { Users, UploadCloud, Calendar, Film, LogIn } from "lucide-react";
import clsx from "clsx";

const items = [
  { to: "/accounts", label: "Accounts", icon: Users },
  { to: "/upload", label: "Upload", icon: UploadCloud },
  { to: "/schedules", label: "Schedules", icon: Calendar },
  { to: "/videos", label: "Videos", icon: Film },
  { to: "/login", label: "Browser login", icon: LogIn },
];

export default function Sidebar() {
  return (
    <aside className="w-64 shrink-0 border-r border-tiktok-border bg-tiktok-panel min-h-screen">
      <div className="p-6 border-b border-tiktok-border">
        <h1 className="text-xl font-black tracking-tight text-white drop-shadow-glitch">
          Tiktok Patricker
        </h1>
        <p className="text-xs text-tiktok-muted mt-1">Local control panel</p>
      </div>
      <nav className="p-3 space-y-1">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              clsx(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
                isActive
                  ? "bg-brand-500/15 text-white before:content-[''] relative"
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
  );
}
