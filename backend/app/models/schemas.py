"""Pydantic domain models shared between engines and the API layer."""
from __future__ import annotations

from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


class OptionType(str, Enum):
    CE = "CE"
    PE = "PE"


class Candle(BaseModel):
    """OHLCV candle for charting (TradingView format compatible)."""

    time: int  # epoch seconds
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0


class OptionLeg(BaseModel):
    """A single option contract snapshot at a strike."""

    strike: float
    option_type: OptionType
    ltp: float = 0.0
    oi: int = 0
    oi_change: int = 0          # change vs previous snapshot
    volume: int = 0
    iv: float = 0.0             # implied volatility (%)
    delta: float = 0.0
    bid: float = 0.0
    ask: float = 0.0


class StrikeRow(BaseModel):
    """Combined CE + PE view for one strike (option-chain row)."""

    strike: float
    call: OptionLeg
    put: OptionLeg


class OptionChain(BaseModel):
    """Full option chain snapshot for an underlying."""

    symbol: str
    spot: float
    atm_strike: float
    timestamp: float
    expiry: str
    rows: List[StrikeRow]


class HeatmapCell(BaseModel):
    strike: float
    call_oi: int
    put_oi: int
    call_oi_change: int
    put_oi_change: int
    call_intensity: float       # 0..1 normalized
    put_intensity: float        # 0..1 normalized


class Heatmap(BaseModel):
    symbol: str
    spot: float
    timestamp: float
    cells: List[HeatmapCell]
    max_call_oi: int
    max_put_oi: int


class WriterSide(str, Enum):
    CALL_WRITER = "CALL_WRITER"   # bearish writers above spot
    PUT_WRITER = "PUT_WRITER"     # bullish writers below spot


class WriterSignal(BaseModel):
    """Detected option-writing activity at a strike."""

    strike: float
    side: WriterSide
    strength: float = Field(ge=0, le=100)   # 0..100 aggression score
    oi_buildup: int                          # contracts added
    notional: float                          # approximate ₹ notional written
    price_unchanged_pct: float               # how flat the underlying stayed
    iv_change: float
    note: str = ""


class StopLossZone(BaseModel):
    """Price level where a cohort of writers is likely to be squeezed."""

    side: WriterSide
    trigger_level: float          # spot level that pressures these writers
    strikes: List[float]
    total_oi: int
    squeeze_pressure: float = Field(ge=0, le=100)
    distance_pct: float           # distance of trigger from current spot


class CascadeAssessment(BaseModel):
    """Probability that a self-reinforcing unwind is forming."""

    symbol: str
    timestamp: float
    direction: str                # "UP", "DOWN", "NEUTRAL"
    probability: float = Field(ge=0, le=100)
    nearest_trigger: Optional[float] = None
    trigger_distance_pct: Optional[float] = None
    fuel_oi: int                  # OI that would unwind if triggered
    drivers: List[str]            # human-readable reasons


class PremiumVelocity(BaseModel):
    """Rate-of-change of ATM straddle / per-strike premiums."""

    symbol: str
    timestamp: float
    atm_straddle: float
    straddle_velocity: float      # ₹/min change
    call_velocity: float
    put_velocity: float
    decay_regime: str             # "ACCELERATING_DECAY", "EXPANSION", "STABLE"
    call_premium: float = 0.0
    put_premium: float = 0.0


class MetricsSnapshot(BaseModel):
    """Aggregate analytics for an underlying at a point in time."""

    symbol: str
    spot: float
    timestamp: float
    pcr: float                    # put-call ratio (OI based)
    pcr_volume: float
    max_pain: float
    total_call_oi: int
    total_put_oi: int


class AlertLevel(str, Enum):
    INFO = "INFO"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"


class Alert(BaseModel):
    id: str
    symbol: str
    level: AlertLevel
    title: str
    message: str
    timestamp: float
    sound: bool = True


class SymbolSnapshot(BaseModel):
    """Everything the dashboard needs for one underlying in a single payload."""

    symbol: str
    spot: float
    timestamp: float
    candle: Candle
    metrics: MetricsSnapshot
    heatmap: Heatmap
    writers: List[WriterSignal]
    stop_loss_zones: List[StopLossZone]
    cascade: CascadeAssessment
    premium_velocity: PremiumVelocity


class WSMessage(BaseModel):
    """Envelope for websocket broadcasts."""

    type: str                     # "snapshot" | "alert" | "ping"
    payload: dict
