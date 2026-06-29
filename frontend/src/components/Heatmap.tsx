import { useMemo } from "react";
import { useStore } from "../store/useStore";
import { fmtCompact, fmtInt } from "../utils/format";

export function Heatmap({ symbol }: { symbol: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);

  const rows = useMemo(() => {
    if (!snap) return [];
    // Show strikes nearest the spot first (centered window)
    const cells = [...snap.heatmap.cells].sort((a, b) => b.strike - a.strike);
    return cells;
  }, [snap]);

  if (!snap) return <Loading title="OI Heatmap" />;

  const atm = snap.heatmap.cells.reduce(
    (best, c) =>
      Math.abs(c.strike - snap.spot) < Math.abs(best - snap.spot) ? c.strike : best,
    snap.heatmap.cells[0]?.strike ?? snap.spot
  );

  return (
    <div className="card flex flex-col h-full">
      <div className="flex items-center justify-between">
        <div className="card-title">OI Heatmap · Call vs Put walls</div>
        <div className="px-4 pt-3 pb-2 text-[11px] stat text-slate-500 flex gap-3">
          <span className="text-accent-put">PUT</span>
          <span className="text-accent-call">CALL</span>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        <table className="w-full text-xs stat">
          <thead className="sticky top-0 bg-base-800 text-slate-500">
            <tr>
              <th className="text-right py-1 font-medium">Put OI</th>
              <th className="text-center py-1 font-medium w-16">Strike</th>
              <th className="text-left py-1 font-medium">Call OI</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const isAtm = c.strike === atm;
              const putPct = Math.round(c.put_intensity * 100);
              const callPct = Math.round(c.call_intensity * 100);
              return (
                <tr
                  key={c.strike}
                  className={isAtm ? "bg-accent-gold/10" : "hover:bg-base-700/40"}
                >
                  {/* Put side (right-aligned bar growing left) */}
                  <td className="py-0.5">
                    <div className="flex items-center justify-end gap-1">
                      <span className="text-slate-400 tabular-nums">
                        {fmtCompact(c.put_oi)}
                      </span>
                      <div className="w-24 h-3 bg-base-700 rounded-sm overflow-hidden flex justify-end">
                        <div
                          className="h-full bg-accent-put/70"
                          style={{ width: `${putPct}%` }}
                          title={`Put OI ${fmtInt(c.put_oi)} (${c.put_oi_change >= 0 ? "+" : ""}${fmtInt(
                            c.put_oi_change
                          )})`}
                        />
                      </div>
                    </div>
                  </td>

                  <td
                    className={`text-center py-0.5 font-semibold ${
                      isAtm ? "text-accent-gold" : "text-slate-300"
                    }`}
                  >
                    {c.strike}
                  </td>

                  {/* Call side (left-aligned bar growing right) */}
                  <td className="py-0.5">
                    <div className="flex items-center gap-1">
                      <div className="w-24 h-3 bg-base-700 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-accent-call/70"
                          style={{ width: `${callPct}%` }}
                          title={`Call OI ${fmtInt(c.call_oi)} (${c.call_oi_change >= 0 ? "+" : ""}${fmtInt(
                            c.call_oi_change
                          )})`}
                        />
                      </div>
                      <span className="text-slate-400 tabular-nums">
                        {fmtCompact(c.call_oi)}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Loading({ title }: { title: string }) {
  return (
    <div className="card h-full flex flex-col">
      <div className="card-title">{title}</div>
      <div className="flex-1 grid place-items-center text-slate-600 text-sm">
        waiting for data…
      </div>
    </div>
  );
}
