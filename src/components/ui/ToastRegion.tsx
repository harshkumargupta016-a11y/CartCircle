"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { Icon } from "./Icon";

export type ToastTone = "info" | "success" | "error";

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [politeMsg, setPoliteMsg] = useState("");
  const [alertMsg, setAlertMsg] = useState("");

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      if (tone === "error") {
        setAlertMsg(message);
      } else {
        setPoliteMsg(message);
      }
      setTimeout(() => {
        dismiss(id);
      }, 4800);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}

      {/* Centralized accessible live regions */}
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {politeMsg}
      </div>
      <div className="visually-hidden" role="alert" aria-atomic="true">
        {alertMsg}
      </div>

      {/* Visual toast stack */}
      {toasts.length > 0 ? (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
          {toasts.map((t) => {
            const toneStyles =
              t.tone === "error"
                ? "bg-[var(--cc-danger-bg)] border-[#f5c2be] text-[var(--cc-danger)]"
                : t.tone === "success"
                  ? "bg-[var(--cc-surface-mint)] border-[#b7dcc3] text-[var(--cc-green)]"
                  : "bg-[var(--cc-surface)] border-[var(--cc-border-strong)] text-[var(--cc-ink)]";

            const ToneIcon = t.tone === "error" ? AlertCircle : t.tone === "success" ? CheckCircle2 : Info;

            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-[var(--cc-radius-md)] border p-3.5 shadow-[var(--cc-shadow-md)] text-sm ${toneStyles}`}
              >
                <Icon icon={ToneIcon} size={18} className="shrink-0 mt-0.5" />
                <p className="flex-1 font-medium leading-snug">{t.message}</p>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss notification"
                  className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-black/5 cursor-pointer"
                >
                  <Icon icon={X} size={15} />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

