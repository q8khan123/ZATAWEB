"""Alert generation from analytics snapshots.

Generates de-duplicated alerts when notable conditions occur: high cascade
probability, spot entering a writer squeeze zone, sudden premium expansion, or
extreme PCR readings. Recent alerts are buffered for the REST endpoint and
pushed live over WebSocket.
"""
from __future__ import annotations

import time
import uuid
from collections import deque
from typing import Deque, Dict, List

from app.models.schemas import (
    Alert,
    AlertLevel,
    SymbolSnapshot,
)

# Cooldown so we don't spam the same alert key
_COOLDOWN_SECONDS = 45.0


class AlertService:
    def __init__(self) -> None:
        self._recent: Deque[Alert] = deque(maxlen=100)
        self._last_fired: Dict[str, float] = {}

    def _can_fire(self, key: str) -> bool:
        now = time.time()
        last = self._last_fired.get(key, 0.0)
        if now - last >= _COOLDOWN_SECONDS:
            self._last_fired[key] = now
            return True
        return False

    def _emit(
        self, symbol: str, level: AlertLevel, title: str, message: str, key: str,
        sound: bool = True,
    ) -> Alert | None:
        if not self._can_fire(f"{symbol}:{key}"):
            return None
        alert = Alert(
            id=str(uuid.uuid4()), symbol=symbol, level=level, title=title,
            message=message, timestamp=time.time(), sound=sound,
        )
        self._recent.append(alert)
        return alert

    def evaluate(self, snap: SymbolSnapshot) -> List[Alert]:
        out: List[Alert] = []

        # Cascade probability
        c = snap.cascade
        if c.probability >= 70:
            a = self._emit(
                snap.symbol, AlertLevel.CRITICAL,
                f"⚡ {snap.symbol} Cascade Imminent ({c.probability:.0f}%)",
                f"{c.direction} cascade — trigger {c.nearest_trigger} "
                f"({c.trigger_distance_pct:.2f}% away), fuel {c.fuel_oi:,} OI",
                key="cascade_high",
            )
            if a:
                out.append(a)
        elif c.probability >= 45:
            a = self._emit(
                snap.symbol, AlertLevel.WARNING,
                f"⚠️ {snap.symbol} Cascade Building ({c.probability:.0f}%)",
                f"{c.direction} pressure near {c.nearest_trigger}",
                key="cascade_mid",
            )
            if a:
                out.append(a)

        # Writer squeeze zones close to spot
        for z in snap.stop_loss_zones:
            if z.squeeze_pressure >= 65 and z.distance_pct <= 0.6:
                a = self._emit(
                    snap.symbol, AlertLevel.WARNING,
                    f"🚨 {snap.symbol} Writer Squeeze {z.side.value}",
                    f"Spot near {z.trigger_level} squeeze zone "
                    f"({z.distance_pct:.2f}% away), pressure {z.squeeze_pressure:.0f}",
                    key=f"squeeze_{z.side.value}",
                )
                if a:
                    out.append(a)

        # Premium expansion (volatility spike)
        pv = snap.premium_velocity
        if pv.decay_regime == "EXPANSION" and pv.straddle_velocity >= 8:
            a = self._emit(
                snap.symbol, AlertLevel.INFO,
                f"📈 {snap.symbol} Premium Expansion",
                f"ATM straddle +{pv.straddle_velocity:.1f} ₹/min — volatility rising",
                key="prem_expansion", sound=False,
            )
            if a:
                out.append(a)

        # Extreme PCR
        pcr = snap.metrics.pcr
        if pcr >= 1.5:
            a = self._emit(
                snap.symbol, AlertLevel.INFO,
                f"📊 {snap.symbol} High PCR {pcr}",
                "Heavy put writing — bullish bias / downside support",
                key="pcr_high", sound=False,
            )
            if a:
                out.append(a)
        elif 0 < pcr <= 0.6:
            a = self._emit(
                snap.symbol, AlertLevel.INFO,
                f"📊 {snap.symbol} Low PCR {pcr}",
                "Heavy call writing — bearish bias / overhead resistance",
                key="pcr_low", sound=False,
            )
            if a:
                out.append(a)

        return out

    def recent(self, limit: int = 50) -> List[Alert]:
        return list(self._recent)[-limit:][::-1]


alert_service = AlertService()
