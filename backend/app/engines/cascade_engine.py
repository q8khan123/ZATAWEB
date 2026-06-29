"""Cascade probability engine.

A 'cascade' is a self-reinforcing move: spot pushes into a writer stop-loss
zone, writers cover (buy back), their hedging pushes spot further, triggering
the next wall — a short-squeeze / gamma-unwind chain.

We estimate the probability and direction from:
  * Distance to the nearest squeeze trigger (closer => higher).
  * OI 'fuel' sitting at/just beyond the trigger.
  * Spot momentum direction relative to the trigger.
  * IV behaviour around the trigger (rising IV = writers getting nervous).
  * PCR skew confirming directional pressure.
"""
from __future__ import annotations

import time
from typing import List, Optional

from app.models.schemas import (
    CascadeAssessment,
    MetricsSnapshot,
    OptionChain,
    StopLossZone,
    WriterSide,
)


def _momentum(chain: OptionChain, prev: Optional[OptionChain]) -> float:
    """Signed % move of spot vs previous snapshot."""
    if prev is None or prev.spot <= 0:
        return 0.0
    return (chain.spot - prev.spot) / prev.spot * 100.0


def assess_cascade(
    chain: OptionChain,
    prev: Optional[OptionChain],
    zones: List[StopLossZone],
    metrics: MetricsSnapshot,
) -> CascadeAssessment:
    spot = chain.spot
    momentum = _momentum(chain, prev)
    drivers: List[str] = []

    if not zones:
        return CascadeAssessment(
            symbol=chain.symbol, timestamp=time.time(), direction="NEUTRAL",
            probability=0.0, fuel_oi=0, drivers=["No active writer zones"],
        )

    # Evaluate each zone, keep the most dangerous (highest score).
    best: Optional[tuple[float, StopLossZone, str]] = None
    for z in zones:
        distance_pct = z.distance_pct
        # Direction that would trigger this zone
        direction = "UP" if z.side == WriterSide.CALL_WRITER else "DOWN"

        # Proximity score (0..40): within 1% is very dangerous
        prox = max(0.0, 40.0 * (1.0 - min(distance_pct / 1.5, 1.0)))
        # Fuel score (0..30): OI that must be bought back if the wall breaks.
        fuel = min(z.total_oi / 3_000_000, 1.0) * 30.0
        # Momentum alignment (0..20)
        aligned = (direction == "UP" and momentum > 0) or (direction == "DOWN" and momentum < 0)
        mom = min(abs(momentum) / 0.3, 1.0) * 20.0 if aligned else 0.0
        # Squeeze pressure already computed (0..10)
        sp = z.squeeze_pressure / 10.0

        score = prox + fuel + mom + sp
        reason = (
            f"{direction} cascade risk: trigger {z.trigger_level:.0f} "
            f"({distance_pct:.2f}% away), {z.total_oi:,} OI fuel"
        )
        if best is None or score > best[0]:
            best = (score, z, direction)
            best_reason = reason

    score, zone, direction = best
    probability = round(min(100.0, score), 1)

    # Build human-readable drivers
    drivers.append(best_reason)
    if abs(momentum) > 0.05:
        drivers.append(f"Spot momentum {momentum:+.2f}% { 'favours' if ((direction=='UP' and momentum>0) or (direction=='DOWN' and momentum<0)) else 'opposes'} the move")
    if direction == "UP" and metrics.pcr < 0.8:
        drivers.append(f"Low PCR {metrics.pcr} (call-writer heavy → upside squeeze fuel)")
    if direction == "DOWN" and metrics.pcr > 1.2:
        drivers.append(f"High PCR {metrics.pcr} (put-writer heavy → downside squeeze fuel)")
    if zone.squeeze_pressure > 60:
        drivers.append(f"Writer squeeze pressure high ({zone.squeeze_pressure})")

    return CascadeAssessment(
        symbol=chain.symbol,
        timestamp=time.time(),
        direction=direction if probability > 15 else "NEUTRAL",
        probability=probability,
        nearest_trigger=zone.trigger_level,
        trigger_distance_pct=zone.distance_pct,
        fuel_oi=zone.total_oi,
        drivers=drivers,
    )
