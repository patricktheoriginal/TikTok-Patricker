import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Trash2, RefreshCcw, LogIn, Download, Users, Smartphone, Monitor } from "lucide-react";
import { Accounts } from "../api/client";
import { useToast } from "../components/Toast";
import { SkeletonRows } from "../components/Skeleton";

export default function AccountsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["accounts"], queryFn: Accounts.list });

  const importMut = useMutation({
    mutationFn: Accounts.importFromDisk,
    onSuccess: imported => {
      qc.invalidateQueries({ queryKey: ["accounts"] });
      toast.push(
        "success",
        imported.length > 0
          ? `Imported ${imported.length} account${imported.length === 1 ? "" : "s"} from disk.`
          : "No new cookie files found in CookiesDir/.",
      );
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => Accounts.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accounts"] });
      toast.push("info", "Account removed.");
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-white">Accounts</h2>
          <p className="text-sm text-tiktok-muted mt-1">
            TikTok accounts saved via CLI or browser login. Want a mobile-web session instead of
            desktop? <code className="text-tiktok-text">python cli.py login -n name -m</code>.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="btn-secondary"
            onClick={() => importMut.mutate()}
            disabled={importMut.isPending}
          >
            <Download size={16} />
            {importMut.isPending ? "Scanning…" : "Import from disk"}
          </button>
          <Link to="/login" className="btn-primary">
            <LogIn size={16} />
            Add via browser
          </Link>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-tiktok-panel2 text-xs uppercase tracking-wide text-tiktok-muted">
            <tr>
              <th className="text-left p-3">Username</th>
              <th className="text-left p-3">Display name</th>
              <th className="text-left p-3">Device</th>
              <th className="text-left p-3">Session</th>
              <th className="text-left p-3">Last used</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tiktok-border">
            {isLoading && <SkeletonRows cols={6} />}
            {!isLoading && data && data.length === 0 && (
              <tr>
                <td className="p-10 text-center text-tiktok-muted" colSpan={6}>
                  <Users className="mx-auto mb-2 opacity-40" size={28} />
                  No accounts yet. Use "Add via browser" or "Import from disk".
                </td>
              </tr>
            )}
            {data?.map(a => (
              <tr key={a.id} className="hover:bg-white/5 transition-colors">
                <td className="p-3 font-medium text-white">{a.username}</td>
                <td className="p-3 text-tiktok-muted">{a.display_name ?? "—"}</td>
                <td className="p-3">
                  <span className="chip bg-tiktok-panel2 text-tiktok-muted inline-flex items-center gap-1">
                    {a.device === "mobile" ? <Smartphone size={12} /> : <Monitor size={12} />}
                    {a.device === "mobile" ? "Mobile" : "Desktop"}
                  </span>
                </td>
                <td className="p-3">
                  <span
                    className={
                      "chip " +
                      (a.has_valid_session
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-amber-500/15 text-amber-400")
                    }
                  >
                    {a.has_valid_session ? "valid" : "needs re-login"}
                  </span>
                </td>
                <td className="p-3 text-tiktok-muted">
                  {a.last_used_at ? new Date(a.last_used_at).toLocaleString() : "—"}
                </td>
                <td className="p-3 text-right space-x-3">
                  <Link to="/login" className="inline-flex items-center gap-1 text-cyan-400 text-xs font-semibold hover:text-cyan-300">
                    <RefreshCcw size={14} /> Re-login
                  </Link>
                  <button
                    className="inline-flex items-center gap-1 text-brand-400 text-xs font-semibold hover:text-brand-300"
                    onClick={() => deleteMut.mutate(a.id)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
