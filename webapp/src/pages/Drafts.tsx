import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FileEdit, Trash2, Upload as UploadIcon } from "lucide-react";
import { Drafts } from "../api/client";
import { useToast } from "../components/Toast";
import { SkeletonRows } from "../components/Skeleton";

export default function DraftsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["drafts"], queryFn: Drafts.list });

  const deleteMut = useMutation({
    mutationFn: (id: number) => Drafts.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["drafts"] });
      toast.push("info", "Draft deleted.");
    },
    onError: (e: any) => toast.push("error", e?.response?.data?.detail ?? e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black tracking-tight text-white">Drafts</h2>
        <p className="text-sm text-tiktok-muted mt-1">
          Saved for later — caption, options, and source, without posting yet. Save one from the
          Upload page.
        </p>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-tiktok-panel2 text-xs uppercase tracking-wide text-tiktok-muted">
            <tr>
              <th className="text-left p-3">Title</th>
              <th className="text-left p-3">Source</th>
              <th className="text-left p-3">Account</th>
              <th className="text-left p-3">Saved</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tiktok-border">
            {isLoading && <SkeletonRows cols={5} />}
            {!isLoading && data && data.length === 0 && (
              <tr>
                <td className="p-10 text-center text-tiktok-muted" colSpan={5}>
                  <FileEdit className="mx-auto mb-2 opacity-40" size={28} />
                  No drafts yet. On the Upload page, fill in a caption/video and hit "Save as draft".
                </td>
              </tr>
            )}
            {data?.map(d => (
              <tr key={d.id} className="hover:bg-white/5 transition-colors">
                <td className="p-3 max-w-xs truncate text-white font-medium" title={d.title}>
                  {d.title || <span className="text-tiktok-muted italic">(no caption)</span>}
                </td>
                <td className="p-3 text-tiktok-muted text-xs">
                  {d.source_type === "youtube" ? "YouTube" : "Library"} · {d.source_ref}
                </td>
                <td className="p-3 text-tiktok-muted">{d.username ?? "—"}</td>
                <td className="p-3 text-tiktok-muted">{new Date(d.created_at).toLocaleString()}</td>
                <td className="p-3 text-right space-x-3">
                  <Link
                    to={`/upload?draft=${d.id}`}
                    className="inline-flex items-center gap-1 text-cyan-400 text-xs font-semibold hover:text-cyan-300"
                  >
                    <UploadIcon size={14} /> Load into Upload
                  </Link>
                  <button
                    className="inline-flex items-center gap-1 text-brand-400 text-xs font-semibold hover:text-brand-300"
                    onClick={() => deleteMut.mutate(d.id)}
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
