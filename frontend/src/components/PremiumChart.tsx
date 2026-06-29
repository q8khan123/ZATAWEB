import { useEffect, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { Group, Panel } from "react-resizable-panels";
import { ResizeHandle } from "./ResizeHandle";
import { api } from "../api/client";
import { useStore } from "../store/useStore";
import type { SymbolSnapshot } from "../types";
import { fmtNum, fmtCompact } from "../utils/format";

interface PremiumBand {
  type: "SL" | "TP";
  price: number;
  pct: number;
  isCall: boolean;
  y: number;
}

export function PremiumChart({ symbol, timeframe }: { symbol: string; timeframe: string }) {
  const callContainerRef = useRef<HTMLDivElement | null>(null);
  const putContainerRef = useRef<HTMLDivElement | null>(null);
  
  const callChartRef = useRef<IChartApi | null>(null);
  const putChartRef = useRef<IChartApi | null>(null);
  
  const callSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const putSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  
  const callSlLineRef = useRef<IPriceLine | null>(null);
  const callTpLineRef = useRef<IPriceLine | null>(null);
  const putSlLineRef = useRef<IPriceLine | null>(null);
  const putTpLineRef = useRef<IPriceLine | null>(null);

  const [atmStrike, setAtmStrike] = useState<number | null>(null);

  // Auto-calculated SL/TP percentages for display
  const [ceSlPct, setCeSlPct] = useState<number>(35);
  const [ceTpPct, setCeTpPct] = useState<number>(50);
  const [peSlPct, setPeSlPct] = useState<number>(35);
  const [peTpPct, setPeTpPct] = useState<number>(50);

  const callLastTimeRef = useRef<number>(0);
  const putLastTimeRef = useRef<number>(0);

  const callBucketRef = useRef<number>(0);
  const callBucketOHLCRef = useRef<{ open: number; high: number; low: number; close: number } | null>(null);

  const putBucketRef = useRef<number>(0);
  const putBucketOHLCRef = useRef<{ open: number; high: number; low: number; close: number } | null>(null);

  const callLtpRef = useRef<number>(0);
  const putLtpRef = useRef<number>(0);

  // Ratios relative to LTP
  const callSlRatioRef = useRef<number>(1.35);
  const callTpRatioRef = useRef<number>(0.50);
  const putSlRatioRef = useRef<number>(1.35);
  const putTpRatioRef = useRef<number>(0.50);

  const [callBands, setCallBands] = useState<PremiumBand[]>([]);
  const [putBands, setPutBands] = useState<PremiumBand[]>([]);
  const [callLtpY, setCallLtpY] = useState<number | null>(null);
  const [putLtpY, setPutLtpY] = useState<number | null>(null);
  const [barSecsLeft, setBarSecsLeft] = useState(0);

  const updateCallBandsRef = useRef<() => void>(() => {});
  const updatePutBandsRef = useRef<() => void>(() => {});

  const updateCallBands = () => {
    const series = callSeriesRef.current;
    if (!series) return;
    const ltp = callLtpRef.current;
    if (ltp <= 0) {
      setCallBands([]);
      return;
    }

    const slPrice = ltp * callSlRatioRef.current;
    const tpPrice = ltp * callTpRatioRef.current;
    
    const slPctVal = Math.round((callSlRatioRef.current - 1) * 100);
    const tpPctVal = Math.round((1 - callTpRatioRef.current) * 100);

    const bands: PremiumBand[] = [];
    const height = callContainerRef.current?.clientHeight || 220;

    const slY = series.priceToCoordinate(slPrice);
    if (slY !== null && slY >= 0 && slY <= height) {
      bands.push({ type: "SL", price: slPrice, pct: slPctVal, isCall: true, y: slY });
    }

    const tpY = series.priceToCoordinate(tpPrice);
    if (tpY !== null && tpY >= 0 && tpY <= height) {
      bands.push({ type: "TP", price: tpPrice, pct: tpPctVal, isCall: true, y: tpY });
    }

    setCallBands(prev => {
      if (prev.length === bands.length && prev.every((p, i) => p.y === bands[i].y && p.price === bands[i].price)) return prev;
      return bands;
    });
  };

  const updatePutBands = () => {
    const series = putSeriesRef.current;
    if (!series) return;
    const ltp = putLtpRef.current;
    if (ltp <= 0) {
      setPutBands([]);
      return;
    }

    const slPrice = ltp * putSlRatioRef.current;
    const tpPrice = ltp * putTpRatioRef.current;

    const slPctVal = Math.round((putSlRatioRef.current - 1) * 100);
    const tpPctVal = Math.round((1 - putTpRatioRef.current) * 100);

    const bands: PremiumBand[] = [];
    const height = putContainerRef.current?.clientHeight || 220;

    const slY = series.priceToCoordinate(slPrice);
    if (slY !== null && slY >= 0 && slY <= height) {
      bands.push({ type: "SL", price: slPrice, pct: slPctVal, isCall: false, y: slY });
    }

    const tpY = series.priceToCoordinate(tpPrice);
    if (tpY !== null && tpY >= 0 && tpY <= height) {
      bands.push({ type: "TP", price: tpPrice, pct: tpPctVal, isCall: false, y: tpY });
    }

    setPutBands(prev => {
      if (prev.length === bands.length && prev.every((p, i) => p.y === bands[i].y && p.price === bands[i].price)) return prev;
      return bands;
    });
  };

  useEffect(() => {
    updateCallBandsRef.current = updateCallBands;
    updatePutBandsRef.current = updatePutBands;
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

  // Initialize Call & Put Charts
  useEffect(() => {
    if (!callContainerRef.current || !putContainerRef.current) return;
    
    // Call chart
    const callChart = createChart(callContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#94a3b8",
        fontFamily: "JetBrains Mono, monospace",
      },
      grid: {
        vertLines: { color: "rgba(148,163,184,0.04)" },
        horzLines: { color: "rgba(148,163,184,0.04)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1e2638" },
      timeScale: { borderColor: "#1e2638", timeVisible: true, secondsVisible: false },
      autoSize: true,
    });
    
    const callSeries = callChart.addCandlestickSeries({
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });

    // Put chart
    const putChart = createChart(putContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#94a3b8",
        fontFamily: "JetBrains Mono, monospace",
      },
      grid: {
        vertLines: { color: "rgba(148,163,184,0.04)" },
        horzLines: { color: "rgba(148,163,184,0.04)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1e2638" },
      timeScale: { borderColor: "#1e2638", timeVisible: true, secondsVisible: false },
      autoSize: true,
    });
    
    const putSeries = putChart.addCandlestickSeries({
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
    });

    callChartRef.current = callChart;
    putChartRef.current = putChart;
    
    callSeriesRef.current = callSeries;
    putSeriesRef.current = putSeries;

    // Right click handlers to reset view
    const handleCallReset = (e: MouseEvent) => {
      e.preventDefault();
      callChartRef.current?.timeScale().fitContent();
    };
    const handlePutReset = (e: MouseEvent) => {
      e.preventDefault();
      putChartRef.current?.timeScale().fitContent();
    };

    const callContainer = callContainerRef.current;
    const putContainer = putContainerRef.current;
    callContainer.addEventListener("contextmenu", handleCallReset);
    putContainer.addEventListener("contextmenu", handlePutReset);

    const handleCallRange = () => {
      requestAnimationFrame(() => {
        updateCallBandsRef.current();
      });
    };
    callChart.timeScale().subscribeVisibleLogicalRangeChange(handleCallRange);

    const handlePutRange = () => {
      requestAnimationFrame(() => {
        updatePutBandsRef.current();
      });
    };
    putChart.timeScale().subscribeVisibleLogicalRangeChange(handlePutRange);

    window.addEventListener("resize", handleCallRange);
    window.addEventListener("resize", handlePutRange);

    return () => {
      window.removeEventListener("resize", handleCallRange);
      window.removeEventListener("resize", handlePutRange);
      callContainer.removeEventListener("contextmenu", handleCallReset);
      putContainer.removeEventListener("contextmenu", handlePutReset);
      callChart.remove();
      putChart.remove();
      callChartRef.current = null;
      putChartRef.current = null;
      callSeriesRef.current = null;
      putSeriesRef.current = null;
      callSlLineRef.current = null;
      callTpLineRef.current = null;
      putSlLineRef.current = null;
      putTpLineRef.current = null;
    };
  }, []);

  // Fetch history when symbol or timeframe changes
  useEffect(() => {
    let cancelled = false;
    callLastTimeRef.current = 0;
    putLastTimeRef.current = 0;
    callBucketRef.current = 0;
    putBucketRef.current = 0;
    callBucketOHLCRef.current = null;
    putBucketOHLCRef.current = null;

    (async () => {
      try {
        const data = await api.optionCandles(symbol, timeframe);
        if (cancelled || !callSeriesRef.current || !putSeriesRef.current) return;

        setAtmStrike(data.strike);

        const callCandles = data.call.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));

        const putCandles = data.put.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }));

        callSeriesRef.current.setData(callCandles);
        putSeriesRef.current.setData(putCandles);

        const tf_seconds = {
          "1m": 60,
          "5m": 300,
          "15m": 900,
          "1h": 3600,
          "4h": 14400,
        }[timeframe] || 60;

        if (callCandles.length) {
          const lastBar = callCandles[callCandles.length - 1];
          callLastTimeRef.current = lastBar.time as number;
          callBucketRef.current = (lastBar.time as number) - ((lastBar.time as number) % tf_seconds);
          callBucketOHLCRef.current = {
            open: lastBar.open,
            high: lastBar.high,
            low: lastBar.low,
            close: lastBar.close,
          };
          callLtpRef.current = lastBar.close;
          
          // Calculate ratios relative to historical close
          const cLtp = lastBar.close || 1;
          const computedCallSl = (data as any).call_sl || (cLtp * 1.35);
          const computedCallTp = (data as any).call_tp || (cLtp * 0.50);
          callSlRatioRef.current = computedCallSl / cLtp;
          callTpRatioRef.current = computedCallTp / cLtp;

          setCeSlPct(Math.round((callSlRatioRef.current - 1) * 100));
          setCeTpPct(Math.round((1 - callTpRatioRef.current) * 100));

          drawLines("call", lastBar.close, callSlRatioRef.current, callTpRatioRef.current);
        }

        if (putCandles.length) {
          const lastBar = putCandles[putCandles.length - 1];
          putLastTimeRef.current = lastBar.time as number;
          putBucketRef.current = (lastBar.time as number) - ((lastBar.time as number) % tf_seconds);
          putBucketOHLCRef.current = {
            open: lastBar.open,
            high: lastBar.high,
            low: lastBar.low,
            close: lastBar.close,
          };
          putLtpRef.current = lastBar.close;

          const pLtp = lastBar.close || 1;
          const computedPutSl = (data as any).put_sl || (pLtp * 1.35);
          const computedPutTp = (data as any).put_tp || (pLtp * 0.50);
          putSlRatioRef.current = computedPutSl / pLtp;
          putTpRatioRef.current = computedPutTp / pLtp;

          setPeSlPct(Math.round((putSlRatioRef.current - 1) * 100));
          setPeTpPct(Math.round((1 - putTpRatioRef.current) * 100));

          drawLines("put", lastBar.close, putSlRatioRef.current, putTpRatioRef.current);
        }

        callChartRef.current?.timeScale().fitContent();
        putChartRef.current?.timeScale().fitContent();
        
        setTimeout(() => {
          updateCallBands();
          updatePutBands();
        }, 100);
      } catch {
        /* filled by live updates */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe]);

  // Live WebSocket updates
  useEffect(() => {
    const unsub = useStore.subscribe((state) => {
      const snap = state.snapshots[symbol] as SymbolSnapshot | undefined;
      if (!snap || !callSeriesRef.current || !putSeriesRef.current) return;

      const pv = snap.premium_velocity;
      const t = Math.floor(pv.timestamp);

      const tf_seconds = {
        "1m": 60,
        "5m": 300,
        "15m": 900,
        "1h": 3600,
        "4h": 14400,
      }[timeframe] || 60;

      const bucket_time = t - (t % tf_seconds);

      // Update Call Candle
      const callLtp = pv.call_premium;
      if (callLtp > 0) {
        callLtpRef.current = callLtp;
        if (bucket_time > callBucketRef.current) {
          callBucketRef.current = bucket_time;
          callBucketOHLCRef.current = { open: callLtp, high: callLtp, low: callLtp, close: callLtp };
          callSeriesRef.current.update({ time: bucket_time as UTCTimestamp, open: callLtp, high: callLtp, low: callLtp, close: callLtp });
          callLastTimeRef.current = bucket_time;
        } else if (callBucketOHLCRef.current) {
          const current = callBucketOHLCRef.current;
          current.high = Math.max(current.high, callLtp);
          current.low = Math.min(current.low, callLtp);
          current.close = callLtp;
          callSeriesRef.current.update({ time: bucket_time as UTCTimestamp, open: current.open, high: current.high, low: current.low, close: current.close });
        }
        drawLines("call", callLtp, callSlRatioRef.current, callTpRatioRef.current);
      }

      // Update Put Candle
      const putLtp = pv.put_premium;
      if (putLtp > 0) {
        putLtpRef.current = putLtp;
        if (bucket_time > putBucketRef.current) {
          putBucketRef.current = bucket_time;
          putBucketOHLCRef.current = { open: putLtp, high: putLtp, low: putLtp, close: putLtp };
          putSeriesRef.current.update({ time: bucket_time as UTCTimestamp, open: putLtp, high: putLtp, low: putLtp, close: putLtp });
          putLastTimeRef.current = bucket_time;
        } else if (putBucketOHLCRef.current) {
          const current = putBucketOHLCRef.current;
          current.high = Math.max(current.high, putLtp);
          current.low = Math.min(current.low, putLtp);
          current.close = putLtp;
          putSeriesRef.current.update({ time: bucket_time as UTCTimestamp, open: current.open, high: current.high, low: current.low, close: current.close });
        }
        drawLines("put", putLtp, putSlRatioRef.current, putTpRatioRef.current);
      }

      updateCallBands();
      updatePutBands();

      // Update LTP Y coords for price badges
      if (callLtpRef.current > 0 && callSeriesRef.current) {
        const y = callSeriesRef.current.priceToCoordinate(callLtpRef.current);
        setCallLtpY(y !== null ? y : null);
      }
      if (putLtpRef.current > 0 && putSeriesRef.current) {
        const y = putSeriesRef.current.priceToCoordinate(putLtpRef.current);
        setPutLtpY(y !== null ? y : null);
      }
    });

    return unsub;
  }, [symbol, timeframe]);

  // Helper to draw stop-loss and take-profit lines dynamically
  function drawLines(side: "call" | "put", currentPrice: number, slRatio: number, tpRatio: number) {
    const series = side === "call" ? callSeriesRef.current : putSeriesRef.current;
    if (!series) return;

    const slPrice = currentPrice * slRatio;
    const tpPrice = currentPrice * tpRatio;

    const slPctVal = Math.round((slRatio - 1) * 100);
    const tpPctVal = Math.round((1 - tpRatio) * 100);

    if (side === "call") {
      // SL Line
      if (callSlLineRef.current) {
        callSlLineRef.current.applyOptions({ price: slPrice, title: `CE SL (+${slPctVal}%)` });
      } else {
        callSlLineRef.current = series.createPriceLine({
          price: slPrice,
          color: "#ef4444", // Red for Stop Loss
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `CE SL (+${slPctVal}%)`,
        });
      }

      // TP Line
      if (callTpLineRef.current) {
        callTpLineRef.current.applyOptions({ price: tpPrice, title: `CE TP (-${tpPctVal}%)` });
      } else {
        callTpLineRef.current = series.createPriceLine({
          price: tpPrice,
          color: "#22c55e", // Green for Take Profit
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `CE TP (-${tpPctVal}%)`,
        });
      }
    } else {
      // SL Line
      if (putSlLineRef.current) {
        putSlLineRef.current.applyOptions({ price: slPrice, title: `PE SL (+${slPctVal}%)` });
      } else {
        putSlLineRef.current = series.createPriceLine({
          price: slPrice,
          color: "#ef4444", // Red for Stop Loss
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `PE SL (+${slPctVal}%)`,
        });
      }

      // TP Line
      if (putTpLineRef.current) {
        putTpLineRef.current.applyOptions({ price: tpPrice, title: `PE TP (-${tpPctVal}%)` });
      } else {
        putTpLineRef.current = series.createPriceLine({
          price: tpPrice,
          color: "#22c55e", // Green for Take Profit
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `PE TP (-${tpPctVal}%)`,
        });
      }
    }
  }

  const snap = useStore((s) => s.snapshots[symbol]);

  const callZone = snap?.stop_loss_zones.find((z) => z.side === "CALL_WRITER");
  const putZone = snap?.stop_loss_zones.find((z) => z.side === "PUT_WRITER");

  return (
    <Group orientation="horizontal" className="h-full w-full min-h-[300px]">
      {/* Call premium chart */}
      <Panel defaultSize={50} minSize={20} className="flex flex-col h-full bg-base-900/40 rounded-xl p-2 border border-base-700/50 relative mr-2">
        <div className="flex justify-between items-center mb-2 px-1 flex-wrap gap-1">
          <div className="text-[10px] uppercase font-bold text-slate-400">
            Call Option (CE) Premium {atmStrike ? `· ${atmStrike}` : ""}
          </div>
          {snap && (
            <div className="text-[10px] font-mono font-bold text-accent-call">
              LTP: {fmtNum(snap.premium_velocity.call_premium)}
            </div>
          )}
          <div className="flex gap-2 text-[9px] font-mono font-bold">
            <span className="text-red-500 bg-red-500/10 px-1.5 py-0.5 rounded">SL: +{ceSlPct}%</span>
            <span className="text-green-500 bg-green-500/10 px-1.5 py-0.5 rounded">TP: -{ceTpPct}%</span>
          </div>
        </div>
        <div className="flex-1 min-h-[340px] relative">
          <div ref={callContainerRef} className="w-full h-full" />
          {/* Call Bands Overlay */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
            {callBands.map((b) => {
              const zone = b.type === "SL" ? callZone : putZone;
              const zoneInfo = zone
                ? ` · ${fmtCompact(zone.total_oi)} contracts (${zone.strikes.length} strikes)`
                : "";
              return (
                <div
                  key={b.type}
                  className="absolute left-0 right-0 flex items-center pointer-events-none"
                  style={{ top: `${b.y - 10}px`, height: "20px" }}
                >
                  {/* Shaded horizontal strip */}
                  <div
                    className={`w-full h-full flex items-center relative transition-all duration-300 ${
                      b.type === "SL" ? "bg-accent-call/[0.03]" : "bg-accent-put/[0.03]"
                    }`}
                  >
                    {/* Left-aligned meter */}
                    <div
                      className={`h-full flex items-center px-3 border-l-[3px] font-mono text-[9px] font-bold text-slate-300 transition-all duration-300 ${
                        b.type === "SL"
                          ? "bg-accent-call/10 border-accent-call"
                          : "bg-accent-put/10 border-accent-put"
                      }`}
                      style={{ width: `${b.type === "SL" ? "68%" : "48%"}` }}
                    >
                      <span className="whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        ATM {b.type}: {fmtNum(b.price)} ({b.type === "SL" ? "+" : "-"}{b.pct}%){zoneInfo}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {/* Call LTP price + bar countdown badge */}
            {callLtpRef.current > 0 && callLtpY !== null && (
              <div
                className="absolute right-0 pointer-events-none select-none transition-all duration-150 ease-out"
                style={{ top: `${callLtpY - 18}px` }}
              >
                <div
                  className="flex flex-col items-center justify-center rounded-sm text-white font-mono font-bold leading-tight px-2 py-[3px] shadow-lg"
                  style={{ background: "#7c3aed", minWidth: "64px" }}
                >
                  <span className="text-[11px] tabular-nums tracking-tight">
                    {fmtNum(callLtpRef.current)}
                  </span>
                  <span className={`text-[10px] tabular-nums ${barSecsLeft <= 10 ? "text-red-300" : "text-purple-200"}`}>
                    {String(Math.floor(barSecsLeft / 60)).padStart(2, "0")}:{String(barSecsLeft % 60).padStart(2, "0")}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </Panel>

      <ResizeHandle direction="horizontal" />

      {/* Put premium chart */}
      <Panel defaultSize={50} minSize={20} className="flex flex-col h-full bg-base-900/40 rounded-xl p-2 border border-base-700/50 relative ml-2">
        <div className="flex justify-between items-center mb-2 px-1 flex-wrap gap-1">
          <div className="text-[10px] uppercase font-bold text-slate-400">
            Put Option (PE) Premium {atmStrike ? `· ${atmStrike}` : ""}
          </div>
          {snap && (
            <div className="text-[10px] font-mono font-bold text-accent-put">
              LTP: {fmtNum(snap.premium_velocity.put_premium)}
            </div>
          )}
          <div className="flex gap-2 text-[9px] font-mono font-bold">
            <span className="text-red-500 bg-red-500/10 px-1.5 py-0.5 rounded">SL: +{peSlPct}%</span>
            <span className="text-green-500 bg-green-500/10 px-1.5 py-0.5 rounded">TP: -{peTpPct}%</span>
          </div>
        </div>
        <div className="flex-1 min-h-[340px] relative">
          <div ref={putContainerRef} className="w-full h-full" />
          {/* Put Bands Overlay */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
            {putBands.map((b) => {
              const zone = b.type === "SL" ? putZone : callZone;
              const zoneInfo = zone
                ? ` · ${fmtCompact(zone.total_oi)} contracts (${zone.strikes.length} strikes)`
                : "";
              return (
                <div
                  key={b.type}
                  className="absolute left-0 right-0 flex items-center pointer-events-none"
                  style={{ top: `${b.y - 10}px`, height: "20px" }}
                >
                  {/* Shaded horizontal strip */}
                  <div
                    className={`w-full h-full flex items-center relative transition-all duration-300 ${
                      b.type === "SL" ? "bg-accent-call/[0.03]" : "bg-accent-put/[0.03]"
                    }`}
                  >
                    {/* Left-aligned meter */}
                    <div
                      className={`h-full flex items-center px-3 border-l-[3px] font-mono text-[9px] font-bold text-slate-300 transition-all duration-300 ${
                        b.type === "SL"
                          ? "bg-accent-call/10 border-accent-call"
                          : "bg-accent-put/10 border-accent-put"
                      }`}
                      style={{ width: `${b.type === "SL" ? "68%" : "48%"}` }}
                    >
                      <span className="whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        ATM {b.type}: {fmtNum(b.price)} ({b.type === "SL" ? "+" : "-"}{b.pct}%){zoneInfo}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {/* Put LTP price + bar countdown badge */}
            {putLtpRef.current > 0 && putLtpY !== null && (
              <div
                className="absolute right-0 pointer-events-none select-none transition-all duration-150 ease-out"
                style={{ top: `${putLtpY - 18}px` }}
              >
                <div
                  className="flex flex-col items-center justify-center rounded-sm text-white font-mono font-bold leading-tight px-2 py-[3px] shadow-lg"
                  style={{ background: "#7c3aed", minWidth: "64px" }}
                >
                  <span className="text-[11px] tabular-nums tracking-tight">
                    {fmtNum(putLtpRef.current)}
                  </span>
                  <span className={`text-[10px] tabular-nums ${barSecsLeft <= 10 ? "text-red-300" : "text-purple-200"}`}>
                    {String(Math.floor(barSecsLeft / 60)).padStart(2, "0")}:{String(barSecsLeft % 60).padStart(2, "0")}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </Panel>
    </Group>
  );
}
