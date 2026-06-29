import { useMemo } from "react";
import { useStore } from "../store/useStore";
import { fmtCompact } from "../utils/format";

interface Props { symbol: string; }

export function OIDistribution({ symbol }: Props) {
  const snap = useStore((s) => s.snapshots[symbol]);

  const data = useMemo(() => {
    if (!snap?.heatmap?.cells) return null;
    const atm = snap.heatmap.spot;
    const step = snap.heatmap.cells[1]?.strike - snap.heatmap.cells[0]?.strike || 50;
    // Pick 10 strikes around ATM (5 below, 5 above)
    const nearCells = snap.heatmap.cells
      .filter((c) => Math.abs(c.strike - atm) <= step * 6)
      .sort((a, b) => a.strike - b.strike)
      .slice(0, 11);

    const maxCall = Math.max(...nearCells.map((c) => c.call_oi), 1);
    const maxPut = Math.max(...nearCells.map((c) => c.put_oi), 1);
    const maxOI = Math.max(maxCall, maxPut);

    return { cells: nearCells, maxOI, atm };
  }, [snap]);

  if (!data || data.cells.length === 0) return null;

  return (
    <div className="card p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          📊 <span>OI Distribution Profile</span>
        </h3>
        <div className="flex items-center gap-3 text-[10px]">
          <span className="flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-sm bg-red-500" />
            <span className="text-slate-400">Call OI</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-sm bg-emerald-500" />
            <span className="text-slate-400">Put OI</span>
          </span>
        </div>
      </div>

      {/* Horizontal bar chart */}
      <div className="flex flex-col gap-1">
        {data.cells.map((cell) => {
          const isAtm = cell.strike === data.atm;
          const callPct = (cell.call_oi / data.maxOI) * 100;
          const putPct = (cell.put_oi / data.maxOI) * 100;
          return (
            <div key={cell.strike} className="flex items-center gap-2">
              {/* Strike label */}
              <div
                className={`text-[10px] font-mono w-[46px] text-right shrink-0 ${isAtm ? "text-amber-400 font-bold" : "text-slate-500"}`}
              >
                {isAtm && <span className="text-[8px] text-amber-500 mr-0.5">▶</span>}
                {cell.strike}
              </div>

              {/* Put bar (left, growing leftward) */}
              <div className="flex-1 flex justify-end">
                <div className="w-full flex items-center justify-end relative h-4">
                  <div
                    className="absolute right-0 h-3 rounded-l-sm transition-all duration-300"
                    style={{
                      width: `${putPct}%`,
                      background: `linear-gradient(to left, #059669, #10b98166)`,
                    }}
                    title={`Put OI: ${fmtCompact(cell.put_oi)}`}
                  />
                </div>
              </div>

              {/* Center divider */}
              <div className={`w-px h-4 shrink-0 ${isAtm ? "bg-amber-500" : "bg-slate-700"}`} />

              {/* Call bar (right, growing rightward) */}
              <div className="flex-1 flex items-center relative h-4">
                <div
                  className="h-3 rounded-r-sm transition-all duration-300"
                  style={{
                    width: `${callPct}%`,
                    background: `linear-gradient(to right, #dc262666, #ef4444)`,
                  }}
                  title={`Call OI: ${fmtCompact(cell.call_oi)}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom summary */}
      <div className="flex justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-800">
        <span>← Put Wall · Max Pain: <span className="text-amber-400 font-mono">{data.atm}</span> · Call Wall →</span>
        <span>PCR: <span className={`font-mono ${(snap?.metrics?.pcr || 1) > 1 ? "text-emerald-400" : "text-red-400"}`}>{(snap?.metrics?.pcr || 0).toFixed(2)}</span></span>
      </div>
    </div>
  );
}
