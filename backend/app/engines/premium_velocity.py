"""Premium velocity tracker.

Tracks the rate-of-change (₹/min) of the ATM straddle and ATM call/put premiums.
Accelerating decay (premiums falling fast) favours writers; rapid expansion
(premiums rising fast) signals writers under pressure / volatility spike.
"""
from __future__ import annotations

import time
from typing import Deque, Optional

from app.core.state import SymbolState
from app.models.schemas import OptionChain, PremiumVelocity

EXPANSION_THRESHOLD = 3.0      # ₹/min rising
DECAY_THRESHOLD = -3.0         # ₹/min falling


def _atm_legs(chain: OptionChain) -> tuple[float, float]:
    """Return (atm_call_ltp, atm_put_ltp)."""
    atm = chain.atm_strike
    for row in chain.rows:
        if row.strike == atm:
            return row.call.ltp, row.put.ltp
    # fallback: closest row
    closest = min(chain.rows, key=lambda r: abs(r.strike - atm))
    return closest.call.ltp, closest.put.ltp


def track_velocity(state: SymbolState, chain: OptionChain) -> PremiumVelocity:
    atm = chain.atm_strike
    ce, pe = _atm_legs(chain)
    straddle = ce + pe
    now = time.time()

    hist: Deque[tuple[float, float, float]] = state.premium_history.setdefault(
        atm, __import__("collections").deque(maxlen=60)
    )
    hist.append((now, ce, pe))

    call_v = pe_v = straddle_v = 0.0
    if len(hist) >= 2:
        t0, ce0, pe0 = hist[0]
        dt_min = max((now - t0) / 60.0, 1e-3)
        call_v = (ce - ce0) / dt_min
        pe_v = (pe - pe0) / dt_min
        straddle_v = ((ce + pe) - (ce0 + pe0)) / dt_min

    if straddle_v >= EXPANSION_THRESHOLD:
        regime = "EXPANSION"
    elif straddle_v <= DECAY_THRESHOLD:
        regime = "ACCELERATING_DECAY"
    else:
        regime = "STABLE"

    return PremiumVelocity(
        symbol=chain.symbol,
        timestamp=now,
        atm_straddle=round(straddle, 2),
        straddle_velocity=round(straddle_v, 3),
        call_velocity=round(call_v, 3),
        put_velocity=round(pe_v, 3),
        decay_regime=regime,
        call_premium=round(ce, 2),
        put_premium=round(pe, 2),
    )
