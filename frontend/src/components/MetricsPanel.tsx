import { useStore } from "../store/useStore";
import { fmtCompact, fmtNum } from "../utils/format";

export function MetricsPanel({ symbol }: { symbol: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);
  if (!snap) return null;
  const m = snap.metrics;

  const pcrBias =
    m.pcr >= 1.2 ? "Bullish" : m.pcr <= 0.7 ? "Bearish" : "Neutral";
  const pcrColor =
    m.pcr >= 1.2 ? "text-accent-put" : m.pcr <= 0.7 ? "text-accent-call" : "text-slate-300";

  return (
    <div className="card">
      <div className="card-title">Key Metrics</div>
      <div className="grid grid-cols-2 gap-px bg-base-600 rounded-b-xl overflow-hidden">
        <Metric label="PCR (OI)" value={fmtNum(m.pcr, 3)} sub={pcrBias} valueClass={pcrColor} />
        <Metric label="PCR (Vol)" value={fmtNum(m.pcr_volume, 3)} />
        <Metric
          label="Max Pain"
          value={fmtNum(m.max_pain, 0)}
          sub={`${m.max_pain > snap.spot ? "above" : "below"} spot`}
          valueClass="text-accent-gold"
        />
        <Metric label="Spot" value={fmtNum(snap.spot)} />
        <Metric label="Total Call OI" value={fmtCompact(m.total_call_oi)} valueClass="text-accent-call" />
        <Metric label="Total Put OI" value={fmtCompact(m.total_put_oi)} valueClass="text-accent-put" />
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  sub,
  valueClass = "text-slate-100",
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
}) {
  return (
    <div className="bg-base-800 px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className={`stat text-lg font-semibold ${valueClass}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
