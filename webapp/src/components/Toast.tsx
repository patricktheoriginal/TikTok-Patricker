import { createContext, useCallback, useContext, useState, ReactNode } from "react";
import { CheckCircle2, XCircle, Info, X } from "lucide-react";
import clsx from "clsx";

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastCtx {
  push: (kind: ToastKind, text: string) => void;
}

const Ctx = createContext<ToastCtx | null>(null);

export function useToast() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const icon: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />,
  error: <XCircle size={18} className="text-brand-500 shrink-0" />,
  info: <Info size={18} className="text-cyan-400 shrink-0" />,
};

const border: Record<ToastKind, string> = {
  success: "border-emerald-500/30",
  error: "border-brand-500/30",
  info: "border-cyan-500/30",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((kind: ToastKind, text: string) => {
    const id = Date.now() + Math.random();
    setItems(prev => [...prev, { id, kind, text }]);
    setTimeout(() => setItems(prev => prev.filter(t => t.id !== id)), 4500);
  }, []);

  const dismiss = (id: number) => setItems(prev => prev.filter(t => t.id !== id));

  return (
    <Ctx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 w-80">
        {items.map(t => (
          <div
            key={t.id}
            className={clsx(
              "flex items-start gap-2 rounded-lg border bg-tiktok-panel px-3 py-2.5 shadow-lg shadow-black/40 animate-[toastIn_0.2s_ease-out]",
              border[t.kind],
            )}
          >
            {icon[t.kind]}
            <p className="text-sm text-tiktok-text flex-1">{t.text}</p>
            <button onClick={() => dismiss(t.id)} className="text-tiktok-muted hover:text-white">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
