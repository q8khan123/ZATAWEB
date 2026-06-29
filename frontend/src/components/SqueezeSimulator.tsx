import { useCallback, useState, useEffect } from "react";
import { useStore } from "../store/useStore";
import { fmtNum, fmtCompact } from "../utils/format";

interface SimResult {
  spotLevel: number;
  ceCallsBreached: number;
  cePutsBreached: number;
  ceContracts: number;
  peContracts: number;
  cePremEst: number;
  pePremEst: number;
  squeezePressure: number;
  direction: "UP" | "DOWN" | "NEUTRAL";
}

function bsApproxPremium(spot: number, strike: number, iv: number, tDays: number, isCall: boolean): number {
  // Simplified ATM approximation: premium ≈ spot * iv * sqrt(T) * 0.4
  const T = Math.max(tDays / 365, 0.001);
  const intrinsic = isCall ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
  const timeVal = spot * (iv / 100) * Math.sqrt(T) * 0.4;
  return Math.max(intrinsic + timeVal, 0.5);
}

interface Props { symbol: string; }

export function SqueezeSimulator({ symbol }: Props) {
  const snap = useStore((s) => s.snapshots[symbol]);
  const [sliderPct, setSliderPct] = useState(0); // -5% to +5%
  const [result, setResult] = useState<SimResult | null>(null);

  const compute = useCallback((pct: number) => {
    if (!snap) return;
    const spot = snap.spot;
    const targetSpot = spot * (1 + pct / 100);
    const rows = snap.heatmap?.cells || [];
    const iv = snap.premium_velocity?.call_premium > 0
      ? Math.min(Math.max((snap.premium_velocity.call_premium / spot) * 100 * 12, 8), 60)
      : 15;

    let ceContracts = 0;
    let peContracts = 0;
    let callsBreached = 0;
    let putsBreached = 0;

    for (const row of rows) {
      // Calls breached = call writers above target spot (squeezed)
      if (pct > 0 && row.strike <= targetSpot) {
        ceContracts += row.call_oi;
        callsBreached++;
      }
      // Puts breached = put writers below target spot (squeezed)
      if (pct < 0 && row.strike >= targetSpot) {
        peContracts += row.put_oi;
        putsBreached++;
      }
    }

    const tDays = 7; // assume 7 days to expiry for demo
    const atm = snap.heatmap?.spot || spot;
    const cePrem = bsApproxPremium(targetSpot, atm, iv, tDays, true);
    const pePrem = bsApproxPremium(targetSpot, atm, iv, tDays, false);

    const squeezed = pct > 0 ? ceContracts : peContracts;
    const totalOI = rows.reduce((a, c) => a + c.call_oi + c.put_oi, 0);
    const pressure = totalOI > 0 ? Math.min((squeezed / totalOI) * 100, 100) : 0;

    setResult({
      spotLevel: targetSpot,
      ceCallsBreached: callsBreached,
      cePutsBreached: putsBreached,
      ceContracts,
      peContracts,
      cePremEst: cePrem,
      pePremEst: pePrem,
      squeezePressure: pressure,
      direction: pct > 0.2 ? "UP" : pct < -0.2 ? "DOWN" : "NEUTRAL",
    });
  }, [snap]);

  useEffect(() => { compute(sliderPct); }, [sliderPct, compute]);

  if (!snap) return null;

  const spot = snap.spot;
  const pctColor = sliderPct > 0 ? "#10b981" : sliderPct < 0 ? "#ef4444" : "#64748b";

  return (
    <div className="card p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          🧪 <span>What-If Squeeze Simulator</span>
        </h3>
        <span className="text-[11px] text-slate-500">Drag to simulate spot movement</span>
      </div>

      {/* Slider */}
      <div className="flex items-center gap-3">
        <span className="text-[11px] text-slate-500 w-8">-5%</span>
        <div className="relative flex-1">
          <input
            type="range"
            min={-5}
            max={5}
            step={0.1}
            value={sliderPct}
            onChange={(e) => setSliderPct(parseFloat(e.target.value))}
            className="w-full h-2 rounded-full appearance-none cursor-pointer"
            style={{
              background: `linear-gradient(to right, #ef444488 0%, #1e2638 50%, #10b98188 100%)`,
            }}
          />
        </div>
        <span className="text-[11px] text-slate-500 w-8 text-right">+5%</span>
      </div>

      {/* Current level display */}
      <div className="flex items-center justify-center gap-3">
        <span className="text-[11px] text-slate-500">SPOT →</span>
        <span className="font-mono text-lg font-bold" style={{ color: pctColor }}>
          {fmtNum(result?.spotLevel || spot, 0)}
        </span>
        <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: `${pctColor}22`, color: pctColor }}>
          {sliderPct >= 0 ? "+" : ""}{sliderPct.toFixed(1)}%
        </span>
        <button
          onClick={() => setSliderPct(0)}
          className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors px-2 py-0.5 border border-slate-700 rounded"
        >
          Reset
        </button>
      </div>

      {result && (
        <div className="grid grid-cols-2 gap-3 mt-1">
          {/* Call side */}
          <div className="bg-red-950/30 border border-red-900/30 rounded-lg p-3">
            <div className="text-[10px] text-red-400 font-semibold mb-2 uppercase tracking-wider">📞 Call Writers Squeezed</div>
            <div className="text-xl font-mono font-bold text-red-300">{fmtCompact(result.ceContracts)}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">{result.ceCallsBreached} strikes breached</div>
            <div className="text-[11px] text-red-400 mt-1.5 font-mono">ATM CE ≈ ₹{fmtNum(result.cePremEst)}</div>
          </div>

          {/* Put side */}
          <div className="bg-emerald-950/30 border border-emerald-900/30 rounded-lg p-3">
            <div className="text-[10px] text-emerald-400 font-semibold mb-2 uppercase tracking-wider">🤲 Put Writers Squeezed</div>
            <div className="text-xl font-mono font-bold text-emerald-300">{fmtCompact(result.peContracts)}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">{result.cePutsBreached} strikes breached</div>
            <div className="text-[11px] text-emerald-400 mt-1.5 font-mono">ATM PE ≈ ₹{fmtNum(result.pePremEst)}</div>
          </div>
        </div>
      )}

      {/* Squeeze pressure meter */}
      {result && (
        <div className="mt-1">
          <div className="flex justify-between text-[10px] text-slate-500 mb-1">
            <span>Squeeze Pressure</span>
            <span className="font-mono font-semibold" style={{ color: result.squeezePressure > 60 ? "#ef4444" : result.squeezePressure > 30 ? "#f59e0b" : "#10b981" }}>
              {result.squeezePressure.toFixed(1)}%
            </span>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${result.squeezePressure}%`,
                background: result.squeezePressure > 60
                  ? "linear-gradient(to right, #b91c1c, #ef4444)"
                  : result.squeezePressure > 30
                  ? "linear-gradient(to right, #92400e, #f59e0b)"
                  : "linear-gradient(to right, #065f46, #10b981)",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
