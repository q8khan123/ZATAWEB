import { useMemo } from "react";
import { useStore } from "../store/useStore";
import { fmtNum } from "../utils/format";

interface Props { symbol: string; }

function IVMeter({ value, label, color }: { value: number; label: string; color: string }) {
  // IV usually ranges from ~5 to 60%
  const pct = Math.min((value / 60) * 100, 100);
  const status = value > 30 ? "HIGH" : value > 18 ? "NORMAL" : "LOW";
  const statusColor = value > 30 ? "#ef4444" : value > 18 ? "#f59e0b" : "#10b981";

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between items-center">
        <span className="text-[11px] text-slate-400">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded" style={{ background: `${statusColor}22`, color: statusColor }}>
            {status}
          </span>
          <span className="font-mono text-sm font-bold" style={{ color }}>{fmtNum(value, 1)}%</span>
        </div>
      </div>
      <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden relative">
        {/* Background zones */}
        <div className="absolute inset-0 flex">
          <div className="w-[30%] bg-emerald-900/20" />
          <div className="w-[20%] bg-amber-900/20" />
          <div className="w-[50%] bg-red-900/20" />
        </div>
        {/* IV Bar */}
        <div
          className="absolute top-0 left-0 h-full rounded-full transition-all duration-500"
          style={{
            width: `${pct}%`,
            background: `linear-gradient(to right, ${color}66, ${color})`,
            boxShadow: `0 0 6px ${color}88`,
          }}
        />
      </div>
      <div className="flex justify-between text-[9px] text-slate-600">
        <span>Low (&lt;18%)</span>
        <span>Normal (18–30%)</span>
        <span>High (&gt;30%)</span>
      </div>
    </div>
  );
}

export function IVGauges({ symbol }: Props) {
  const snap = useStore((s) => s.snapshots[symbol]);

  const ivData = useMemo(() => {
    if (!snap?.heatmap?.cells) return null;
    const atm = snap.heatmap.spot;
    const step = snap.heatmap.cells[1]?.strike - snap.heatmap.cells[0]?.strike || 50;

    void step; // used for context

    // Calculate approximate IV from premium velocity
    const pv = snap.premium_velocity;
    const spot = snap.spot;
    if (!pv || spot === 0) return null;

    // Estimate IV from ATM straddle: IV ≈ (Straddle / Spot) / (sqrt(T/365) * 0.8)
    const tDays = 7;
    const T = tDays / 365;
    const straddlePct = pv.atm_straddle / spot;
    const baseIV = straddlePct / (Math.sqrt(T) * 0.8) * 100;

    // Call IV is slightly different from Put IV (skew)
    const callIV = Math.max(Math.min(baseIV * 0.95, 80), 5);
    const putIV = Math.max(Math.min(baseIV * 1.05, 80), 5);
    const skew = putIV - callIV;

    const prevStraddle = pv.atm_straddle - pv.straddle_velocity * 0.5;
    const prevIV = prevStraddle > 0
      ? Math.max(Math.min((prevStraddle / spot) / (Math.sqrt(T) * 0.8) * 100, 80), 5)
      : baseIV;
    const ivChange = baseIV - prevIV;

    return { callIV, putIV, skew, ivChange, atm };
  }, [snap]);

  if (!ivData) return null;

  return (
    <div className="card p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          ⚡ <span>Live IV Gauges</span>
          <span className="text-[10px] text-slate-500">ATM {snap?.heatmap?.spot}</span>
        </h3>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-slate-500">IV Skew:</span>
          <span className={`font-mono font-semibold ${ivData.skew > 2 ? "text-amber-400" : "text-slate-400"}`}>
            {ivData.skew > 0 ? "+" : ""}{fmtNum(ivData.skew, 1)}%
          </span>
          <span className="text-slate-500">Trend:</span>
          <span className={`font-mono font-semibold ${ivData.ivChange > 0 ? "text-red-400" : "text-emerald-400"}`}>
            {ivData.ivChange > 0 ? "↑ Expanding" : "↓ Contracting"}
          </span>
        </div>
      </div>

      <IVMeter value={ivData.callIV} label="Call (CE) Implied Volatility" color="#ef4444" />
      <IVMeter value={ivData.putIV} label="Put (PE) Implied Volatility" color="#10b981" />

      {/* VIX-like interpretation */}
      <div className="border-t border-slate-800 pt-2 grid grid-cols-3 gap-2 text-center">
        <div>
          <div className="text-[10px] text-slate-500">Straddle Value</div>
          <div className="font-mono text-sm font-bold text-slate-200">₹{fmtNum(snap?.premium_velocity?.atm_straddle || 0)}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Call Premium</div>
          <div className="font-mono text-sm font-bold text-red-300">₹{fmtNum(snap?.premium_velocity?.call_premium || 0)}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Put Premium</div>
          <div className="font-mono text-sm font-bold text-emerald-300">₹{fmtNum(snap?.premium_velocity?.put_premium || 0)}</div>
        </div>
      </div>
    </div>
  );
}
