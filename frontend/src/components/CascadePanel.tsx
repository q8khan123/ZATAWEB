import { useStore } from "../store/useStore";
import { fmtCompact, fmtNum } from "../utils/format";

export function CascadePanel({ symbol }: { symbol: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);
  if (!snap) return null;
  const c = snap.cascade;

  const pct = Math.round(c.probability);
  const dirColor =
    c.direction === "UP"
      ? "text-accent-put"
      : c.direction === "DOWN"
      ? "text-accent-call"
      : "text-slate-400";
  const arcColor =
    pct >= 70 ? "#ef4444" : pct >= 45 ? "#f5b301" : "#38bdf8";

  // semicircle gauge geometry
  const r = 52;
  const circ = Math.PI * r; // half circle
  const dash = (pct / 100) * circ;

  return (
    <div className="card">
      <div className="card-title">⚡ Cascade Engine</div>
      <div className="px-4 pb-4 flex gap-4 items-center">
        <div className="relative shrink-0">
          <svg width="130" height="78" viewBox="0 0 130 78">
            <path
              d="M 13 70 A 52 52 0 0 1 117 70"
              fill="none"
              stroke="#1e2638"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
              d="M 13 70 A 52 52 0 0 1 117 70"
              fill="none"
              stroke={arcColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${dash} ${circ}`}
              className={pct >= 70 ? "animate-pulseglow" : ""}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-end pb-1">
            <span className="stat text-2xl font-bold" style={{ color: arcColor }}>
              {pct}%
            </span>
            <span className={`text-xs font-semibold ${dirColor}`}>
              {c.direction === "UP" ? "▲ " : c.direction === "DOWN" ? "▼ " : ""}
              {c.direction}
            </span>
          </div>
        </div>

        <div className="flex-1 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Nearest trigger</span>
            <span className="stat text-slate-200">
              {c.nearest_trigger != null ? fmtNum(c.nearest_trigger, 0) : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Distance</span>
            <span className="stat text-slate-200">
              {c.trigger_distance_pct != null
                ? `${fmtNum(c.trigger_distance_pct)}%`
                : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">OI fuel</span>
            <span className="stat text-slate-200">{fmtCompact(c.fuel_oi)}</span>
          </div>
        </div>
      </div>

      {c.drivers.length > 0 && (
        <ul className="px-4 pb-4 space-y-1 border-t border-base-600 pt-3">
          {c.drivers.map((d, i) => (
            <li key={i} className="text-[11px] text-slate-400 flex gap-1.5">
              <span className="text-accent-gold">›</span>
              {d}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
