import { useStore } from "../store/useStore";
import { fmtNum } from "../utils/format";

export function SymbolTabs() {
  const symbols = useStore((s) => s.symbols);
  const active = useStore((s) => s.activeSymbol);
  const snapshots = useStore((s) => s.snapshots);
  const setActive = useStore((s) => s.setActiveSymbol);

  if (!symbols.length) return null;

  return (
    <div className="flex items-center gap-2 overflow-x-auto py-0.5">
      {symbols.map((sym) => {
        const snap = snapshots[sym];
        const isActive = sym === active;
        const spot = snap?.spot;
        const cascade = snap?.cascade;
        return (
          <button
            key={sym}
            onClick={() => setActive(sym)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1 transition whitespace-nowrap ${
              isActive
                ? "border-accent-gold/60 bg-base-700 text-slate-100"
                : "border-base-600 bg-base-800 text-slate-400 hover:bg-base-700"
            }`}
          >
            <div className="text-left">
              <div className="text-xs font-bold leading-tight">{sym}</div>
              <div className="stat text-[10px] text-slate-500 font-mono leading-none">
                {spot != null ? fmtNum(spot) : "—"}
              </div>
            </div>
            {cascade && cascade.probability >= 45 && (
              <span
                className={`badge text-[9px] px-1 py-0.5 ${
                  cascade.direction === "UP"
                    ? "bg-accent-put/20 text-accent-put"
                    : "bg-accent-call/20 text-accent-call"
                }`}
              >
                {cascade.direction === "UP" ? "▲" : "▼"}{" "}
                {cascade.probability.toFixed(0)}%
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
