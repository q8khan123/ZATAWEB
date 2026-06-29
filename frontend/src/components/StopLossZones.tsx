import { useStore } from "../store/useStore";
import { fmtCompact, fmtNum } from "../utils/format";

export function StopLossZones({ symbol }: { symbol: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);
  if (!snap) return null;
  const zones = snap.stop_loss_zones;

  return (
    <div className="card">
      <div className="card-title">🚨 Writer Stop-Loss Zones</div>
      <div className="px-3 pb-3 space-y-2">
        {zones.length === 0 && (
          <div className="text-center text-slate-600 text-sm py-4">
            No active squeeze zones
          </div>
        )}
        {zones.map((z) => {
          const isCall = z.side === "CALL_WRITER";
          const danger = z.squeeze_pressure >= 65;
          return (
            <div
              key={z.side}
              className={`rounded-lg border px-3 py-2 ${
                danger
                  ? isCall
                    ? "border-accent-call/50 bg-accent-call/5"
                    : "border-accent-put/50 bg-accent-put/5"
                  : "border-base-600 bg-base-700/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-sm font-semibold ${
                    isCall ? "text-accent-call" : "text-accent-put"
                  }`}
                >
                  {isCall ? "Call writers (resistance)" : "Put writers (support)"}
                </span>
                <span className="stat text-sm font-bold">
                  {fmtNum(z.trigger_level, 0)}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex-1 h-2 bg-base-600 rounded overflow-hidden">
                  <div
                    className={`h-full ${
                      danger ? "animate-pulseglow" : ""
                    } ${isCall ? "bg-accent-call" : "bg-accent-put"}`}
                    style={{ width: `${z.squeeze_pressure}%` }}
                  />
                </div>
                <span className="stat text-xs text-slate-300 w-10 text-right">
                  {z.squeeze_pressure.toFixed(0)}%
                </span>
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] stat text-slate-500">
                <span>{fmtNum(z.distance_pct)}% away</span>
                <span>{fmtCompact(z.total_oi)} OI fuel</span>
              </div>
              <div className="mt-1 text-[10px] stat text-slate-400">
                Strikes: <span className="text-slate-300 font-mono">{z.strikes.map((s) => fmtNum(s, 0)).join(", ")}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
