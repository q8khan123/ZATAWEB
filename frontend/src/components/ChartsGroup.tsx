import { useState, useRef, useEffect } from "react";
import { PriceChart } from "./PriceChart";
import { PremiumChart } from "./PremiumChart";
import { Group, Panel } from "react-resizable-panels";
import { ResizeHandle } from "./ResizeHandle";

const TF_SECONDS: Record<string, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
};

function BarCloseCountdown({ timeframe }: { timeframe: string }) {
  const [secsLeft, setSecsLeft] = useState(0);

  useEffect(() => {
    const tfSec = TF_SECONDS[timeframe] ?? 60;
    const tick = () => {
      const now = Math.floor(Date.now() / 1000);
      const remaining = tfSec - (now % tfSec);
      setSecsLeft(remaining);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timeframe]);

  const tfSec = TF_SECONDS[timeframe] ?? 60;
  const pct = ((tfSec - secsLeft) / tfSec) * 100;
  const urgent = secsLeft <= 10;
  const m = Math.floor(secsLeft / 60);
  const s = secsLeft % 60;
  const display = m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;

  return (
    <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-base-700/60 border border-base-600">
      <span className="text-[9px] text-slate-500 uppercase tracking-wider font-semibold">BAR</span>
      {/* Mini arc progress ring */}
      <svg width="18" height="18" className="-rotate-90">
        <circle cx="9" cy="9" r="7" fill="none" stroke="#1e2638" strokeWidth="2.5" />
        <circle
          cx="9" cy="9" r="7"
          fill="none"
          stroke={urgent ? "#ef4444" : "#38bdf8"}
          strokeWidth="2.5"
          strokeDasharray={`${2 * Math.PI * 7}`}
          strokeDashoffset={`${2 * Math.PI * 7 * (1 - pct / 100)}`}
          strokeLinecap="round"
          className="transition-all duration-1000"
        />
      </svg>
      <span
        className={`font-mono text-[12px] font-bold tabular-nums ${
          urgent ? "text-red-400 animate-pulse" : "text-slate-200"
        }`}
      >
        {display}
      </span>
    </div>
  );
}

export function ChartsGroup({ symbol }: { symbol: string }) {
  const [timeframe, setTimeframe] = useState<string>("1m");
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleFullscreen = () => {
    if (!cardRef.current) return;
    if (!document.fullscreenElement) {
      cardRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handlePopout = () => {
    const popoutUrl = `${window.location.origin}${window.location.pathname}?popout=charts&symbol=${symbol}`;
    window.open(popoutUrl, "_blank", "width=1200,height=800,menubar=no,toolbar=no,status=no");
  };

  const isPopedOut = window.location.search.includes("popout=charts");

  return (
    <div
      ref={cardRef}
      className={`card flex flex-col h-full bg-base-800 border border-base-600 rounded-xl shadow-lg ${
        isPopedOut ? "w-full h-screen p-4 rounded-none border-none" : ""
      }`}
    >
      {/* Group Header */}
      <div className="flex items-center justify-between px-4 pt-3 pb-3 border-b border-base-600/50 flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <div className="card-title !p-0 font-bold text-slate-100 text-xs">
            {symbol} CHARTS GROUP
          </div>
          
          {/* Shared Timeframe Toolbar */}
          <div className="flex items-center bg-base-700/50 rounded-lg p-0.5 border border-base-600">
            {["1m", "5m", "15m", "1h", "4h"].map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition ${
                  timeframe === tf
                    ? "bg-accent-info/20 text-accent-info"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {tf.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Bar close countdown */}
          <BarCloseCountdown timeframe={timeframe} />
        </div>

        {/* Group Controls */}
        <div className="flex items-center gap-2">
          {/* Popout Button (Hide if already inside popout) */}
          {!isPopedOut && (
            <button
              onClick={handlePopout}
              title="Popout charts in new window"
              className="grid place-items-center w-7 h-7 rounded-lg border border-base-600 text-slate-500 hover:text-slate-300 hover:bg-base-600 transition text-xs"
            >
              ↗
            </button>
          )}

          {/* Fullscreen Button */}
          <button
            onClick={handleFullscreen}
            title="Toggle fullscreen group"
            className="grid place-items-center w-7 h-7 rounded-lg border border-base-600 text-slate-500 hover:text-slate-300 hover:bg-base-600 transition text-xs"
          >
            ⛶
          </button>
        </div>
      </div>

      {/* Group Charts Body */}
      <div className="flex-1 p-4 overflow-hidden">
        <Group orientation="vertical" className="w-full h-full">
          {/* Spot Price Chart */}
          <Panel defaultSize={45} minSize={20} className="pb-2">
            <PriceChart symbol={symbol} timeframe={timeframe} />
          </Panel>

          <ResizeHandle direction="vertical" />

          {/* Premium CE / PE Charts */}
          <Panel defaultSize={55} minSize={20} className="pt-2">
            <PremiumChart symbol={symbol} timeframe={timeframe} />
          </Panel>
        </Group>
      </div>
    </div>
  );
}
