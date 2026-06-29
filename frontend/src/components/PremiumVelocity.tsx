import { useStore } from "../store/useStore";
import { fmtNum, fmtSigned } from "../utils/format";

const regimeMeta: Record<string, { label: string; color: string; icon: string }> = {
  EXPANSION: { label: "Expansion", color: "text-accent-call", icon: "📈" },
  ACCELERATING_DECAY: { label: "Accelerating Decay", color: "text-accent-put", icon: "📉" },
  STABLE: { label: "Stable", color: "text-slate-400", icon: "➖" },
};

export function PremiumVelocity({ symbol }: { symbol: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);
  if (!snap) return null;
  const pv = snap.premium_velocity;
  const meta = regimeMeta[pv.decay_regime] ?? regimeMeta.STABLE;

  return (
    <div className="card">
      <div className="card-title">📉 Premium Velocity (ATM)</div>
      <div className="px-4 pb-4">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[11px] text-slate-500">ATM Straddle</div>
            <div className="stat text-2xl font-bold text-slate-100">
              {fmtNum(pv.atm_straddle)}
            </div>
          </div>
          <div className={`text-right ${meta.color}`}>
            <div className="text-sm font-semibold">
              {meta.icon} {meta.label}
            </div>
            <div className="stat text-xs">
              {fmtSigned(pv.straddle_velocity)} ₹/min
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <VelBar label="Call" value={pv.call_velocity} />
          <VelBar label="Put" value={pv.put_velocity} />
        </div>
      </div>
    </div>
  );
}

function VelBar({ label, value }: { label: string; value: number }) {
  const positive = value >= 0;
  const width = Math.min(Math.abs(value) * 4, 100);
  return (
    <div className="bg-base-700/50 rounded-lg px-3 py-2">
      <div className="flex justify-between">
        <span className="text-slate-500">{label}</span>
        <span className={`stat ${positive ? "text-accent-call" : "text-accent-put"}`}>
          {fmtSigned(value)}
        </span>
      </div>
      <div className="mt-1 h-1.5 bg-base-600 rounded overflow-hidden">
        <div
          className={positive ? "h-full bg-accent-call" : "h-full bg-accent-put"}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}
