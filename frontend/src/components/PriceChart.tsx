import { useEffect, useRef, useState } from "react";
import {
  CandlestickData,
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { api } from "../api/client";
import { useStore } from "../store/useStore";
import type { SymbolSnapshot } from "../types";
import { fmtNum, fmtCompact } from "../utils/format";

interface VisibleBand {
  id: string;
  strike: number;
  isCall: boolean;
  strength: number;
  strengthText: string;
  label: string;
  y: number;
}

export function PriceChart({ symbol, timeframe }: { symbol: string; timeframe: string }) {
  const snap = useStore((s) => s.snapshots[symbol]);
  
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastTimeRef = useRef<number>(0);
  
  const currentBucketRef = useRef<number>(0);
  const currentBucketOHLCRef = useRef<{ open: number; high: number; low: number; close: number } | null>(null);

  const [visibleBands, setVisibleBands] = useState<VisibleBand[]>([]);
  const [lastPrice, setLastPrice] = useState<number | null>(null);
  const [lastPriceY, setLastPriceY] = useState<number | null>(null);
  const [barSecsLeft, setBarSecsLeft] = useState(0);
  
  const latestSnapRef = useRef<SymbolSnapshot | null>(null);
  const prevOverlaysStrRef = useRef<string>("");
  const updateBandsPositionRef = useRef<() => void>(() => {});

  const updateBandsPosition = () => {
    const series = seriesRef.current;
    const currentSnap = latestSnapRef.current;
    if (!series || !currentSnap) {
      setVisibleBands([]);
      return;
    }

    const bands: VisibleBand[] = [];
    const activeWriters = currentSnap.writers || [];
    const height = containerRef.current?.clientHeight || 400;

    for (const w of activeWriters) {
      const y = series.priceToCoordinate(w.strike);
      if (y !== null && y >= 0 && y <= height) {
        const isCall = w.side === "CALL_WRITER";
        
        let strengthText = "WEAK";
        if (w.strength >= 75) strengthText = "VERY HARD";
        else if (w.strength >= 50) strengthText = "HARD";

        bands.push({
          id: `${w.side}-${w.strike}`,
          strike: w.strike,
          isCall,
          strength: w.strength,
          strengthText,
          label: `${fmtCompact(w.notional)} ₹`,
          y,
        });
      }
    }
    setVisibleBands(prev => {
      if (prev.length === bands.length && prev.every((p, i) => p.y === bands[i].y && p.strike === bands[i].strike)) return prev;
      return bands;
    });
  };

  // Keep refs updated
  useEffect(() => {
    latestSnapRef.current = snap || null;
    updateBandsPosition();
    // update last price Y coordinate
    if (snap && seriesRef.current) {
      const lp = snap.spot;
      setLastPrice(lp);
      const y = seriesRef.current.priceToCoordinate(lp);
      setLastPriceY(y !== null ? y : null);
    }
  }, [snap]);

  useEffect(() => {
    updateBandsPositionRef.current = updateBandsPosition;
  });

  // Bar close countdown ticker
  useEffect(() => {
    const TF_SEC: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400 };
    const tfSec = TF_SEC[timeframe] ?? 60;
    const tick = () => {
      const now = Math.floor(Date.now() / 1000);
      setBarSecsLeft(tfSec - (now % tfSec));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timeframe]);

  // Create chart once
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    
    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#94a3b8",
        fontFamily: "JetBrains Mono, monospace",
      },
      grid: {
        vertLines: { color: "rgba(148,163,184,0.06)" },
        horzLines: { color: "rgba(148,163,184,0.06)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1e2638" },
      timeScale: {
        borderColor: "#1e2638",
        timeVisible: true,
        secondsVisible: false,
      },
      autoSize: true,
    });
    
    const series = chart.addCandlestickSeries({
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });
    
    chartRef.current = chart;
    seriesRef.current = series;

    // Right click to reset view
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      chartRef.current?.timeScale().fitContent();
    };
    container.addEventListener("contextmenu", handleContextMenu);

    const handleRangeChange = () => {
      requestAnimationFrame(() => {
        updateBandsPositionRef.current();
      });
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeChange);
    window.addEventListener("resize", handleRangeChange);

    return () => {
      window.removeEventListener("resize", handleRangeChange);
      container.removeEventListener("contextmenu", handleContextMenu);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      priceLinesRef.current = [];
    };
  }, []);

  // Load history when symbol or timeframe changes
  useEffect(() => {
    let cancelled = false;
    lastTimeRef.current = 0;
    currentBucketRef.current = 0;
    currentBucketOHLCRef.current = null;
    
    (async () => {
      try {
        const candles = await api.candles(symbol, 500, timeframe);
        if (cancelled || !seriesRef.current) return;
        const data: CandlestickData[] = candles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));
        seriesRef.current.setData(data);
        
        if (data.length) {
          const lastBar = data[data.length - 1];
          lastTimeRef.current = lastBar.time as number;
          
          const tf_seconds = {
            "1m": 60,
            "5m": 300,
            "15m": 900,
            "1h": 3600,
            "4h": 14400,
          }[timeframe] || 60;
          
          currentBucketRef.current = (lastBar.time as number) - ((lastBar.time as number) % tf_seconds);
          currentBucketOHLCRef.current = {
            open: lastBar.open,
            high: lastBar.high,
            low: lastBar.low,
            close: lastBar.close,
          };
        }
        
        chartRef.current?.timeScale().fitContent();
        // Update bands position after data is loaded and rendered
        setTimeout(() => {
          updateBandsPosition();
        }, 100);
      } catch {
        /* will be filled by live updates */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe]);

  // Live updates: candle + overlays
  useEffect(() => {
    const unsub = useStore.subscribe((state) => {
      const snap = state.snapshots[symbol] as SymbolSnapshot | undefined;
      const series = seriesRef.current;
      if (!snap || !series) return;

      const c = snap.candle;
      if (c) {
        const tf_seconds = {
          "1m": 60,
          "5m": 300,
          "15m": 900,
          "1h": 3600,
          "4h": 14400,
        }[timeframe] || 60;
        
        const bucket_time = c.time - (c.time % tf_seconds);
        
        if (bucket_time > currentBucketRef.current) {
          currentBucketRef.current = bucket_time;
          currentBucketOHLCRef.current = { open: c.open, high: c.high, low: c.low, close: c.close };
          series.update({ time: bucket_time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close });
          lastTimeRef.current = bucket_time;
        } else if (currentBucketOHLCRef.current) {
          const current = currentBucketOHLCRef.current;
          current.high = Math.max(current.high, c.high);
          current.low = Math.min(current.low, c.low);
          current.close = c.close;
          series.update({ time: bucket_time as UTCTimestamp, open: current.open, high: current.high, low: current.low, close: current.close });
        }
      }
      drawOverlays(series, snap);
      updateBandsPosition();
    });
    return unsub;
  }, [symbol, timeframe]);

  function drawOverlays(
    series: ISeriesApi<"Candlestick">,
    snap: SymbolSnapshot
  ) {
    const topWriters = (snap.writers || []).slice(0, 4);
    const stateStr = JSON.stringify({
      mp: snap.metrics.max_pain,
      z: snap.stop_loss_zones.map(z => `${z.side}-${z.trigger_level}-${z.squeeze_pressure}`),
      w: topWriters.map(w => `${w.side}-${w.strike}-${w.strength}`)
    });
    
    if (prevOverlaysStrRef.current === stateStr) return;
    prevOverlaysStrRef.current = stateStr;

    for (const pl of priceLinesRef.current) series.removePriceLine(pl);
    priceLinesRef.current = [];

    priceLinesRef.current.push(
      series.createPriceLine({
        price: snap.metrics.max_pain,
        color: "#f5b301",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Max Pain",
      })
    );

    for (const z of snap.stop_loss_zones) {
      const isCall = z.side === "CALL_WRITER";
      priceLinesRef.current.push(
        series.createPriceLine({
          price: z.trigger_level,
          color: isCall ? "#ef4444" : "#22c55e",
          lineWidth: z.squeeze_pressure >= 60 ? 2 : 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `${isCall ? "Call" : "Put"} SL ${z.squeeze_pressure.toFixed(0)}%`,
        })
      );
    }

    // Top 4 option-writing walls (strongest resistance/support strikes)
    for (const w of topWriters) {
      const isCall = w.side === "CALL_WRITER";
      priceLinesRef.current.push(
        series.createPriceLine({
          price: w.strike,
          color: isCall ? "rgba(239, 68, 68, 0.45)" : "rgba(34, 197, 94, 0.45)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${isCall ? "CE" : "PE"} Wall ${w.strike} (${w.strength.toFixed(0)}%)`,
        })
      );
    }
  }

  return (
    <div className="flex flex-col h-full bg-base-900/40 rounded-xl p-2 border border-base-700/50 relative">
      <div className="flex items-center justify-between px-2 pb-2">
        <div className="text-[10px] uppercase font-bold text-slate-400">
          Spot Index Chart {snap ? `· ${snap.writers.length} Active Writers` : ""}
        </div>
        {snap && (
          <div className="flex items-center gap-3 text-xs stat">
            <span className="text-slate-400">
              LTP{" "}
              <span className="text-slate-100 font-semibold">
                {fmtNum(snap.spot)}
              </span>
            </span>
            <span className="text-accent-gold">
              MP {fmtNum(snap.metrics.max_pain, 0)}
            </span>
          </div>
        )}
      </div>
      <div className="flex-1 min-h-[300px] relative">
        <div ref={containerRef} className="w-full h-full px-1" />
        {/* Overlay bands */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
          {visibleBands.map((b) => (
            <div
              key={b.id}
              className="absolute left-0 right-0 flex items-center pointer-events-none"
              style={{ top: `${b.y - 10}px`, height: "20px" }}
            >
              {/* Full width shaded band */}
              <div
                className={`w-full h-full flex items-center relative transition-all duration-300 ${
                  b.isCall ? "bg-accent-call/[0.03]" : "bg-accent-put/[0.03]"
                }`}
              >
                {/* Meter bar inside the band */}
                <div
                  className={`h-full flex items-center px-3 border-l-[3px] font-mono text-[9px] font-bold text-slate-300 transition-all duration-300 ${
                    b.isCall
                      ? "bg-accent-call/10 border-accent-call"
                      : "bg-accent-put/10 border-accent-put"
                  }`}
                  style={{ width: `${Math.min(100, b.strength * 0.45)}%` }}
                >
                  <span className="whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {b.strike} · {b.label} · {b.strengthText}
                  </span>
                </div>
              </div>
            </div>
          ))}

          {/* ── TradingView-style price + bar-close label on right edge ── */}
          {lastPrice !== null && lastPriceY !== null && (
            <div
              className="absolute right-0 pointer-events-none select-none transition-all duration-150 ease-out"
              style={{ top: `${lastPriceY - 18}px` }}
            >
              <div
                className="flex flex-col items-center justify-center rounded-sm text-white font-mono font-bold leading-tight px-2 py-[3px] shadow-lg"
                style={{ background: "#7c3aed", minWidth: "72px" }}
              >
                <span className="text-[11px] tabular-nums tracking-tight">
                  {fmtNum(lastPrice, 2)}
                </span>
                <span
                  className={`text-[10px] tabular-nums ${barSecsLeft <= 10 ? "text-red-300" : "text-purple-200"}`}
                >
                  {String(Math.floor(barSecsLeft / 60)).padStart(2, "0")}:{String(barSecsLeft % 60).padStart(2, "0")}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
