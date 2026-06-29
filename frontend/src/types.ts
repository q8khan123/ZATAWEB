// Domain types mirroring backend/app/models/schemas.py

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type OptionType = "CE" | "PE";

export interface OptionLeg {
  strike: number;
  option_type: OptionType;
  ltp: number;
  oi: number;
  oi_change: number;
  volume: number;
  iv: number;
  delta: number;
  bid: number;
  ask: number;
}

export interface StrikeRow {
  strike: number;
  call: OptionLeg;
  put: OptionLeg;
}

export interface OptionChain {
  symbol: string;
  spot: number;
  atm_strike: number;
  timestamp: number;
  expiry: string;
  rows: StrikeRow[];
}

export interface HeatmapCell {
  strike: number;
  call_oi: number;
  put_oi: number;
  call_oi_change: number;
  put_oi_change: number;
  call_intensity: number;
  put_intensity: number;
}

export interface Heatmap {
  symbol: string;
  spot: number;
  timestamp: number;
  cells: HeatmapCell[];
  max_call_oi: number;
  max_put_oi: number;
}

export type WriterSide = "CALL_WRITER" | "PUT_WRITER";

export interface WriterSignal {
  strike: number;
  side: WriterSide;
  strength: number;
  oi_buildup: number;
  notional: number;
  price_unchanged_pct: number;
  iv_change: number;
  note: string;
}

export interface StopLossZone {
  side: WriterSide;
  trigger_level: number;
  strikes: number[];
  total_oi: number;
  squeeze_pressure: number;
  distance_pct: number;
}

export interface CascadeAssessment {
  symbol: string;
  timestamp: number;
  direction: "UP" | "DOWN" | "NEUTRAL";
  probability: number;
  nearest_trigger: number | null;
  trigger_distance_pct: number | null;
  fuel_oi: number;
  drivers: string[];
}

export interface PremiumVelocity {
  symbol: string;
  timestamp: number;
  atm_straddle: number;
  straddle_velocity: number;
  call_velocity: number;
  put_velocity: number;
  decay_regime: "ACCELERATING_DECAY" | "EXPANSION" | "STABLE";
  call_premium: number;
  put_premium: number;
}

export interface MetricsSnapshot {
  symbol: string;
  spot: number;
  timestamp: number;
  pcr: number;
  pcr_volume: number;
  max_pain: number;
  total_call_oi: number;
  total_put_oi: number;
}

export type AlertLevel = "INFO" | "WARNING" | "CRITICAL";

export interface Alert {
  id: string;
  symbol: string;
  level: AlertLevel;
  title: string;
  message: string;
  timestamp: number;
  sound: boolean;
}

export interface SymbolSnapshot {
  symbol: string;
  spot: number;
  timestamp: number;
  candle: Candle;
  metrics: MetricsSnapshot;
  heatmap: Heatmap;
  writers: WriterSignal[];
  stop_loss_zones: StopLossZone[];
  cascade: CascadeAssessment;
  premium_velocity: PremiumVelocity;
}

export interface WSMessage {
  type: "snapshot" | "alert" | "ping" | "pong";
  payload: Record<string, unknown>;
}
