"""Instrument metadata and strike helpers for Indian index options."""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass


@dataclass(frozen=True)
class IndexSpec:
    symbol: str
    strike_step: int          # gap between strikes
    lot_size: int
    num_strikes: int          # strikes to track on each side of ATM
    base_spot: float          # seed spot for simulation


# Reasonable defaults (lot sizes change periodically via SEBI/exchange circulars).
INDEX_SPECS: dict[str, IndexSpec] = {
    "NIFTY": IndexSpec("NIFTY", strike_step=50, lot_size=75, num_strikes=20, base_spot=24_500),
    "BANKNIFTY": IndexSpec("BANKNIFTY", strike_step=100, lot_size=35, num_strikes=20, base_spot=52_000),
    "FINNIFTY": IndexSpec("FINNIFTY", strike_step=50, lot_size=65, num_strikes=20, base_spot=23_800),
    "SENSEX": IndexSpec("SENSEX", strike_step=100, lot_size=20, num_strikes=20, base_spot=80_500),
}


def get_spec(symbol: str) -> IndexSpec:
    spec = INDEX_SPECS.get(symbol.upper())
    if spec is None:
        # Fallback generic spec
        return IndexSpec(symbol.upper(), strike_step=50, lot_size=50, num_strikes=20, base_spot=20_000)
    return spec


def atm_strike(spot: float, step: int) -> float:
    """Nearest strike to spot."""
    return round(spot / step) * step


def strike_ladder(spot: float, step: int, n: int) -> list[float]:
    """Symmetric ladder of strikes centered on ATM."""
    atm = atm_strike(spot, step)
    return [atm + i * step for i in range(-n, n + 1)]


def nearest_weekly_expiry(today: dt.date | None = None) -> str:
    """Return the upcoming weekly (Thursday) expiry as an ISO date string.

    Nifty weekly options historically expire on Thursday. If today is Thursday,
    use today; otherwise the next Thursday.
    """
    today = today or dt.date.today()
    # Monday=0 ... Thursday=3
    days_ahead = (3 - today.weekday()) % 7
    expiry = today + dt.timedelta(days=days_ahead)
    return expiry.isoformat()


def time_to_expiry_years(expiry_iso: str, now: dt.datetime | None = None) -> float:
    """Fraction of a year until expiry, floored to a tiny positive value."""
    now = now or dt.datetime.now()
    expiry = dt.datetime.fromisoformat(expiry_iso)
    # assume 15:30 IST close on expiry day
    expiry = expiry.replace(hour=15, minute=30)
    seconds = max((expiry - now).total_seconds(), 60.0)
    return seconds / (365.0 * 24 * 3600)
