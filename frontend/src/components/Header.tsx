import { useEffect, useState } from "react";
import { useStore } from "../store/useStore";
import { requestNotificationPermission } from "../utils/notify";
import { SymbolTabs } from "./SymbolTabs";

const connStyles: Record<string, string> = {
  live: "bg-accent-put/20 text-accent-put",
  connecting: "bg-accent-gold/20 text-accent-gold animate-pulseglow",
  disconnected: "bg-accent-call/20 text-accent-call",
};

// NSE/BSE market hours in IST: 09:15 – 15:30
const MARKET_OPEN_H = 9, MARKET_OPEN_M = 15;
const MARKET_CLOSE_H = 15, MARKET_CLOSE_M = 30;

function getISTNow() {
  // IST = UTC + 5:30
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  return new Date(utcMs + 5.5 * 3600_000);
}

function MarketClock() {
  const [now, setNow] = useState(getISTNow);

  useEffect(() => {
    const id = setInterval(() => setNow(getISTNow()), 1000);
    return () => clearInterval(id);
  }, []);

  const h = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds();
  const day = now.getDay(); // 0=Sun, 6=Sat
  const isWeekend = day === 0 || day === 6;

  const totalMinNow = h * 60 + m;
  const openMin = MARKET_OPEN_H * 60 + MARKET_OPEN_M;
  const closeMin = MARKET_CLOSE_H * 60 + MARKET_CLOSE_M;
  const isOpen = !isWeekend && totalMinNow >= openMin && totalMinNow < closeMin;
  const isPreOpen = !isWeekend && totalMinNow >= openMin - 15 && totalMinNow < openMin;

  // Countdown seconds
  let countdownSec = 0;
  let countdownLabel = "";
  if (isOpen) {
    countdownSec = (closeMin - totalMinNow) * 60 - s;
    countdownLabel = "CLOSE IN";
  } else if (isPreOpen) {
    countdownSec = (openMin - totalMinNow) * 60 - s;
    countdownLabel = "OPENS IN";
  } else if (!isWeekend && totalMinNow < openMin) {
    countdownSec = (openMin - totalMinNow) * 60 - s;
    countdownLabel = "OPENS IN";
  }

  const cdH = Math.floor(countdownSec / 3600);
  const cdM = Math.floor((countdownSec % 3600) / 60);
  const cdS = countdownSec % 60;
  const countdown = countdownSec > 0
    ? cdH > 0
      ? `${cdH}h ${String(cdM).padStart(2, "0")}m`
      : `${String(cdM).padStart(2, "0")}:${String(cdS).padStart(2, "0")}`
    : "";

  const timeStr = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

  const statusColor = isOpen ? "#10b981" : isPreOpen ? "#f59e0b" : "#ef4444";
  const statusLabel = isWeekend ? "HOLIDAY" : isOpen ? "LIVE" : isPreOpen ? "PRE-OPEN" : "CLOSED";
  const urgentClose = isOpen && countdownSec < 1800; // last 30 min

  return (
    <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-lg border border-slate-700/60 bg-slate-800/50">
      {/* Status dot + label */}
      <span
        className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${urgentClose ? "animate-pulse" : ""}`}
        style={{ color: statusColor }}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-current" />
        {statusLabel}
      </span>

      {/* Divider */}
      <span className="text-slate-700">|</span>

      {/* IST clock */}
      <span className="font-mono text-[12px] text-slate-300 tabular-nums">{timeStr}</span>

      {/* Countdown */}
      {countdown && (
        <>
          <span className="text-slate-700">|</span>
          <span className="text-[10px] text-slate-500">{countdownLabel}</span>
          <span
            className={`font-mono text-[13px] font-bold tabular-nums ${urgentClose ? "text-red-400" : "text-slate-200"}`}
          >
            {countdown}
          </span>
        </>
      )}
    </div>
  );
}

export function Header() {
  const connection = useStore((s) => s.connection);
  const dataSource = useStore((s) => s.dataSource);
  const tokenValid = useStore((s) => s.tokenValid);
  const tokenTimeLeft = useStore((s) => s.tokenTimeLeft);
  const soundEnabled = useStore((s) => s.soundEnabled);
  const desktopEnabled = useStore((s) => s.desktopEnabled);
  const unseen = useStore((s) => s.unseenAlerts);
  const toggleSound = useStore((s) => s.toggleSound);
  const onToggleDesktop = async () => {
    if (!desktopEnabled) {
      const ok = await requestNotificationPermission();
      setDesktopEnabled(ok);
    } else {
      setDesktopEnabled(false);
    }
  };
  const setDesktopEnabled = useStore((s) => s.setDesktopEnabled);
  const clearUnseen = useStore((s) => s.clearUnseen);

  return (
    <header className="flex items-center justify-between gap-4 px-5 py-2 border-b border-base-600 bg-base-800/80 backdrop-blur sticky top-0 z-30 flex-wrap sm:flex-nowrap">
      <div className="flex items-center gap-3">
        <div className="grid place-items-center w-9 h-9 rounded-lg bg-gradient-to-br from-accent-gold to-accent-call font-black text-base-900">
          W
        </div>
        <div>
          <h1 className="text-base font-bold leading-tight tracking-tight">
            Writer Hunt <span className="text-accent-gold">Pro</span>
          </h1>
          <p className="text-[11px] text-slate-500 leading-tight">
            Option-writer detection &amp; cascade engine
          </p>
        </div>
      </div>

      {/* Render compact Symbol Tabs inline inside the header row */}
      <SymbolTabs />

      {/* Market clock + countdown */}
      <MarketClock />

      <div className="flex items-center gap-2 sm:gap-3">
        <span className="hidden sm:inline-flex badge bg-base-600 text-slate-300 items-center gap-1.5">
          src: <span className="text-accent-info font-mono">{dataSource}</span>
          {dataSource === "kite" && (
            <span className={`text-[10px] ${tokenValid ? "text-accent-put font-medium" : "text-accent-call font-bold animate-pulse"}`}>
              ({tokenValid ? `Active · Expiry ${tokenTimeLeft}` : "Invalid/Expired Token"})
            </span>
          )}
        </span>
        <span className={`badge ${connStyles[connection]}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current" />
          {connection}
        </span>

        <button
          onClick={toggleSound}
          title="Toggle alert sound"
          className={`grid place-items-center w-8 h-8 rounded-lg border border-base-600 transition ${
            soundEnabled ? "text-accent-gold" : "text-slate-500"
          } hover:bg-base-600`}
        >
          {soundEnabled ? "🔔" : "🔕"}
        </button>

        <button
          onClick={onToggleDesktop}
          title="Toggle desktop notifications"
          className={`hidden sm:grid place-items-center w-8 h-8 rounded-lg border border-base-600 transition ${
            desktopEnabled ? "text-accent-info" : "text-slate-500"
          } hover:bg-base-600`}
        >
          🖥️
        </button>

        <button
          onClick={clearUnseen}
          title="Alerts"
          className="relative grid place-items-center w-8 h-8 rounded-lg border border-base-600 hover:bg-base-600"
        >
          🚨
          {unseen > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 grid place-items-center text-[10px] font-bold rounded-full bg-accent-call text-white">
              {unseen > 9 ? "9+" : unseen}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
