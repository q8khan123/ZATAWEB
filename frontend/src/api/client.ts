import type { Alert, Candle, SymbolSnapshot } from "../types";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";
export const WS_BASE = import.meta.env.VITE_WS_BASE || "ws://localhost:8000";

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText} for ${path}`);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => getJSON<{ status: string; data_source: string }>("/health"),
  symbols: () => getJSON<string[]>("/api/market/symbols"),
  dataSource: () => getJSON<{ source: string; valid: boolean; time_left: string }>("/api/market/source"),
  candles: (symbol: string, limit = 500, timeframe = "1m") =>
    getJSON<Candle[]>(`/api/market/${symbol}/candles?limit=${limit}&timeframe=${timeframe}`),
  snapshots: () => getJSON<SymbolSnapshot[]>("/api/analytics/snapshots"),
  snapshot: (symbol: string) =>
    getJSON<SymbolSnapshot>(`/api/analytics/${symbol}/snapshot`),
  premiumHistory: (symbol: string) =>
    getJSON<{ time: number; call: number; put: number }[]>(`/api/analytics/${symbol}/premium-history`),
  optionCandles: (symbol: string, timeframe = "1m", limit = 500) =>
    getJSON<{ strike: number; call: Candle[]; put: Candle[] }>(
      `/api/market/${symbol}/option-candles?timeframe=${timeframe}&limit=${limit}`
    ),
  alerts: (limit = 50) =>
    getJSON<Alert[]>(`/api/analytics/alerts?limit=${limit}`),
};
