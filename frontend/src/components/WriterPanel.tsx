import { useStore } from "../store/useStore";
import { fmtCompact, fmtSigned } from "../utils/format";

export function WriterPanel({ symbol }: { symbol: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);
  if (!snap) return null;

  const writers = snap.writers;

  return (
    <div className="card flex flex-col h-full">
      <div className="card-title">🎯 Writer Detection {writers.length > 0 ? `(${writers.length})` : ""}</div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        {writers.length === 0 && (
          <div className="text-center text-slate-600 text-sm py-6">
            No significant writing detected
          </div>
        )}
        {writers.map((w) => {
          const isCall = w.side === "CALL_WRITER";
          return (
            <div
              key={`${w.side}-${w.strike}`}
              className="flex items-center gap-2 rounded-lg bg-base-700/50 px-3 py-2"
            >
              <span
                className={`badge ${
                  isCall
                    ? "bg-accent-call/20 text-accent-call"
                    : "bg-accent-put/20 text-accent-put"
                }`}
              >
                {isCall ? "CALL" : "PUT"}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="stat font-semibold text-slate-200">
                    {w.strike}
                  </span>
                  <span className="stat text-xs text-slate-400">
                    {fmtCompact(w.notional)} ₹
                  </span>
                </div>
                <div className="mt-1 h-1.5 bg-base-600 rounded overflow-hidden">
                  <div
                    className={isCall ? "h-full bg-accent-call" : "h-full bg-accent-put"}
                    style={{ width: `${w.strength}%` }}
                  />
                </div>
              </div>
              <div className="text-right shrink-0 w-14">
                <div className="stat text-sm font-bold text-slate-100">
                  {w.strength.toFixed(0)}
                </div>
                <div
                  className={`text-[10px] stat ${
                    w.oi_buildup >= 0 ? "text-accent-put" : "text-accent-call"
                  }`}
                >
                  {fmtSigned(w.oi_buildup, 0)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
