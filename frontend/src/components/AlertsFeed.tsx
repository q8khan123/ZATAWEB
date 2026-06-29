import { useStore } from "../store/useStore";
import { fmtTime } from "../utils/format";
import type { AlertLevel } from "../types";

const levelStyle: Record<AlertLevel, string> = {
  CRITICAL: "border-l-accent-call",
  WARNING: "border-l-accent-gold",
  INFO: "border-l-accent-info",
};

export function AlertsFeed() {
  const alerts = useStore((s) => s.alerts);

  return (
    <div className="card flex flex-col h-full">
      <div className="card-title">🔔 Alert Feed</div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        {alerts.length === 0 && (
          <div className="text-center text-slate-600 text-sm py-6">
            No alerts yet
          </div>
        )}
        {alerts.map((a) => (
          <div
            key={a.id}
            className={`border-l-2 ${levelStyle[a.level]} bg-base-700/40 rounded-r-lg px-3 py-2`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200 truncate">
                {a.title}
              </span>
              <span className="stat text-[10px] text-slate-500 shrink-0">
                {fmtTime(a.timestamp)}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">{a.message}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
