import { useState, useRef } from "react";
import { PriceChart } from "./PriceChart";
import { PremiumChart } from "./PremiumChart";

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
      <div className="flex-1 flex flex-col gap-4 p-4 overflow-y-auto">
        {/* Spot Price Chart */}
        <div className="flex-1 min-h-[380px] xl:min-h-[420px]">
          <PriceChart symbol={symbol} timeframe={timeframe} />
        </div>

        {/* Premium CE / PE Charts */}
        <div className="h-[280px] xl:h-[300px]">
          <PremiumChart symbol={symbol} timeframe={timeframe} />
        </div>
      </div>
    </div>
  );
}
