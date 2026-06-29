import { useEffect, useRef, useState } from "react";
import { useStore } from "../store/useStore";
import type { Alert, AlertLevel } from "../types";

const levelStyle: Record<AlertLevel, string> = {
  CRITICAL: "border-accent-call bg-accent-call/10",
  WARNING: "border-accent-gold bg-accent-gold/10",
  INFO: "border-accent-info bg-accent-info/10",
};

const TOAST_MS = 6000;

export function Toasts() {
  const alerts = useStore((s) => s.alerts);
  const [toasts, setToasts] = useState<Alert[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(false);

  useEffect(() => {
    // On first run, mark existing alerts as seen (don't toast history).
    if (!mountedRef.current) {
      mountedRef.current = true;
      for (const a of alerts) seenRef.current.add(a.id);
      return;
    }
    const fresh = alerts.filter((a) => !seenRef.current.has(a.id));
    if (fresh.length === 0) return;
    for (const a of fresh) seenRef.current.add(a.id);
    setToasts((prev) => [...fresh, ...prev].slice(0, 4));

    const timers = fresh.map((a) =>
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== a.id));
      }, TOAST_MS)
    );
    return () => timers.forEach(clearTimeout);
  }, [alerts]);

  const dismiss = (id: string) =>
    setToasts((prev) => prev.filter((t) => t.id !== id));

  return (
    <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((a) => (
        <div
          key={a.id}
          className={`pointer-events-auto border rounded-xl px-4 py-3 shadow-xl backdrop-blur bg-base-800/95 animate-slidein ${levelStyle[a.level]}`}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-semibold text-slate-100">
              {a.title}
            </span>
            <button
              onClick={() => dismiss(a.id)}
              className="text-slate-500 hover:text-slate-200 leading-none"
            >
              ✕
            </button>
          </div>
          <p className="text-xs text-slate-400 mt-1">{a.message}</p>
        </div>
      ))}
    </div>
  );
}
