"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastKind = "success" | "error" | "warning" | "info";
type Toast = { id: number; kind: ToastKind; message: string };

type ConfirmOptions = {
  title: string;
  description?: string;
  message?: string;
  confirmLabel?: string;
  destructive?: boolean;
  danger?: boolean;
};

type FeedbackContextValue = {
  notify: (message: string, kind?: ToastKind) => void;
  confirmAction: (options: ConfirmOptions) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackContextValue>({
  notify: () => {},
  confirmAction: async () => false,
});

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<{
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);

  const notify = useCallback((message: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const confirmAction = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setDialog({ options, resolve });
    });
  }, []);

  function closeDialog(result: boolean) {
    if (!dialog) return;
    dialog.resolve(result);
    setDialog(null);
  }

  return (
    <FeedbackContext.Provider value={{ notify, confirmAction }}>
      {children}

      {toasts.length > 0 && (
        <div
          className="fixed right-5 bottom-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)]"
          role="status"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed backdrop-blur-xl shadow-lg transition-all ${
                toast.kind === "success"
                  ? "border-emerald-500/30 bg-emerald-50/95 text-emerald-950 dark:bg-zinc-900/95 dark:text-emerald-200"
                  : toast.kind === "error"
                    ? "border-rose-500/30 bg-rose-50/95 text-rose-950 dark:bg-zinc-900/95 dark:text-rose-200"
                    : toast.kind === "warning"
                      ? "border-amber-500/30 bg-amber-50/95 text-amber-950 dark:bg-zinc-900/95 dark:text-amber-200"
                      : "border-zinc-300 bg-white/95 text-zinc-900 dark:border-white/15 dark:bg-zinc-900/95 dark:text-zinc-100"
              }`}
            >
              {toast.kind === "success" ? (
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              ) : toast.kind === "error" || toast.kind === "warning" ? (
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
              ) : (
                <Info size={15} className="mt-0.5 shrink-0" />
              )}
              <span className="flex-1">{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
                className="opacity-60 hover:opacity-100 shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chryna-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-6 shadow-2xl">
            <h3 id="chryna-confirm-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              {dialog.options.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {dialog.options.description ?? dialog.options.message}
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => closeDialog(false)}
                className="rounded-lg border border-zinc-200 dark:border-white/15 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => closeDialog(true)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white whitespace-nowrap ${
                  dialog.options.destructive || dialog.options.danger
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-indigo-600 hover:bg-indigo-700"
                }`}
              >
                {dialog.options.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  return useContext(FeedbackContext);
}
