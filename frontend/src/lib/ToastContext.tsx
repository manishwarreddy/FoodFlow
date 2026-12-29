import { AnimatePresence, motion } from "framer-motion";
import { Check, Info, X, XCircle } from "lucide-react";
import {
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ToastContext, type ToastTone } from "./ToastContextBase";

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}
let toastId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);
  const notify = useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = ++toastId;
      setToasts((current) => [...current, { id, message, tone }]);
      window.setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );
  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        <AnimatePresence>
          {toasts.map((toast) => {
            const Icon =
              toast.tone === "success" ? Check : toast.tone === "error" ? XCircle : Info;
            return (
              <motion.div
                key={toast.id}
                className={`toast toast-${toast.tone}`}
                role={toast.tone === "error" ? "alert" : "status"}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24 }}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{toast.message}</span>
                <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}>
                  <X size={15} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
