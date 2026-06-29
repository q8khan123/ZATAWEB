"""Black-Scholes option pricing & greeks (used by the simulation source
and for theoretical comparisons)."""
from __future__ import annotations

import math

SQRT_2PI = math.sqrt(2.0 * math.pi)


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _norm_pdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / SQRT_2PI


def _d1_d2(spot: float, strike: float, t: float, vol: float, r: float) -> tuple[float, float]:
    vol = max(vol, 1e-6)
    t = max(t, 1e-6)
    d1 = (math.log(spot / strike) + (r + 0.5 * vol * vol) * t) / (vol * math.sqrt(t))
    d2 = d1 - vol * math.sqrt(t)
    return d1, d2


def bs_price(spot: float, strike: float, t: float, vol: float, r: float, is_call: bool) -> float:
    """Black-Scholes price. vol is decimal (e.g. 0.15), t in years."""
    if t <= 0:
        intrinsic = (spot - strike) if is_call else (strike - spot)
        return max(intrinsic, 0.0)
    d1, d2 = _d1_d2(spot, strike, t, vol, r)
    if is_call:
        return spot * _norm_cdf(d1) - strike * math.exp(-r * t) * _norm_cdf(d2)
    return strike * math.exp(-r * t) * _norm_cdf(-d2) - spot * _norm_cdf(-d1)


def bs_delta(spot: float, strike: float, t: float, vol: float, r: float, is_call: bool) -> float:
    if t <= 0:
        if is_call:
            return 1.0 if spot > strike else 0.0
        return -1.0 if spot < strike else 0.0
    d1, _ = _d1_d2(spot, strike, t, vol, r)
    return _norm_cdf(d1) if is_call else _norm_cdf(d1) - 1.0


def implied_vol(price: float, spot: float, strike: float, t: float, r: float, is_call: bool) -> float:
    """Recover IV from a price via bisection. Returns decimal vol."""
    if price <= 0 or t <= 0:
        return 0.0
    lo, hi = 1e-4, 5.0
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        theo = bs_price(spot, strike, t, mid, r, is_call)
        if abs(theo - price) < 1e-4:
            return mid
        if theo > price:
            hi = mid
        else:
            lo = mid
    return 0.5 * (lo + hi)
