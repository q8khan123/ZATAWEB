"""Writer detection engine.

Identifies aggressive option *writing* (shorting) and the price zones where
those writers are most likely to be forced out (stop-loss / squeeze zones).

Heuristics (industry-standard interpretation of OI + price action):
  * OI rising + premium flat/falling  => fresh writing (bearish for that strike's
    option buyers). Call writing above spot = resistance; Put writing below = support.
  * The further the strike from spot and the larger the OI wall, the stronger the
    writer commitment.
  * Squeeze risk grows as spot approaches a written strike, especially if IV is
    already ticking up (writers starting to hedge/cover).

Detection model: a writer "wall" is a strike whose absolute OI is large relative
to the chain (a meaningful fraction of the heaviest strike). The side is set by
the strike's position vs spot (calls above = resistance writers, puts below =
support writers). Recent OI buildup and benign premium action *confirm* and boost
the aggression score; active unwinding reduces it.
"""
from __future__ import annotations

from typing import Dict, List, Optional

from app.core.instruments import IndexSpec
from app.models.schemas import (
    OptionChain,
    StopLossZone,
    WriterSide,
    WriterSignal,
)

# Tunables
WALL_OI_FRACTION = 0.35        # strike OI must be >= 35% of the heaviest strike
STRONG_OI_BUILDUP = 30_000     # buildup that maxes the confirmation bonus
MAX_SIGNALS = 12               # cap returned signals to the most significant


def detect_writers(
    chain: OptionChain,
    prev: Optional[OptionChain],
    oi_changes: Dict[float, tuple[int, int]],
    spec: IndexSpec,
) -> List[WriterSignal]:
    signals: List[WriterSignal] = []
    spot = chain.spot
    prev_map = {r.strike: r for r in prev.rows} if prev else {}

    max_call_oi = max((r.call.oi for r in chain.rows), default=1) or 1
    max_put_oi = max((r.put.oi for r in chain.rows), default=1) or 1
    call_wall_floor = max_call_oi * WALL_OI_FRACTION
    put_wall_floor = max_put_oi * WALL_OI_FRACTION

    for row in chain.rows:
        cc, pc = oi_changes.get(row.strike, (0, 0))
        prev_row = prev_map.get(row.strike)

        # ── Call writing (resistance), strikes at/above spot ──
        if row.call.oi >= call_wall_floor and row.strike >= spot - spec.strike_step:
            price_chg = _pct_change(
                prev_row.call.ltp if prev_row else row.call.ltp, row.call.ltp
            )
            iv_chg = (row.call.iv - prev_row.call.iv) if prev_row else 0.0
            strength = _strength(row.call.oi, max_call_oi, cc, price_chg, row.strike, spot, spec)
            signals.append(
                WriterSignal(
                    strike=row.strike,
                    side=WriterSide.CALL_WRITER,
                    strength=round(strength, 1),
                    oi_buildup=cc,
                    notional=round(row.call.oi * spec.lot_size * row.call.ltp, 0),
                    price_unchanged_pct=round(price_chg, 3),
                    iv_change=round(iv_chg, 3),
                    note=_note(WriterSide.CALL_WRITER, row.strike, spot),
                )
            )

        # ── Put writing (support), strikes at/below spot ──
        if row.put.oi >= put_wall_floor and row.strike <= spot + spec.strike_step:
            price_chg = _pct_change(
                prev_row.put.ltp if prev_row else row.put.ltp, row.put.ltp
            )
            iv_chg = (row.put.iv - prev_row.put.iv) if prev_row else 0.0
            strength = _strength(row.put.oi, max_put_oi, pc, price_chg, row.strike, spot, spec)
            signals.append(
                WriterSignal(
                    strike=row.strike,
                    side=WriterSide.PUT_WRITER,
                    strength=round(strength, 1),
                    oi_buildup=pc,
                    notional=round(row.put.oi * spec.lot_size * row.put.ltp, 0),
                    price_unchanged_pct=round(price_chg, 3),
                    iv_change=round(iv_chg, 3),
                    note=_note(WriterSide.PUT_WRITER, row.strike, spot),
                )
            )

    signals.sort(key=lambda s: s.strength, reverse=True)
    return signals[:MAX_SIGNALS]


def _pct_change(old: float, new: float) -> float:
    if old <= 0:
        return 0.0
    return (new - old) / old * 100.0


def _strength(
    oi: int,
    max_oi: int,
    oi_buildup: int,
    price_chg_pct: float,
    strike: float,
    spot: float,
    spec: IndexSpec,
) -> float:
    """0..100 aggression score for writing at this strike.

    Composition:
      * Wall size (0..50): absolute OI relative to the heaviest strike.
      * Buildup confirmation (0..20): fresh OI added boosts; unwinding subtracts.
      * Premium behaviour (0..15): clean when premium isn't spiking up.
      * Proximity (0..15): walls nearer spot matter more for S/R.
    """
    wall_comp = min(oi / max_oi, 1.0) * 50.0

    if oi_buildup >= 0:
        build_comp = min(oi_buildup / STRONG_OI_BUILDUP, 1.0) * 20.0
    else:  # active unwinding weakens the writer thesis
        build_comp = -min(abs(oi_buildup) / STRONG_OI_BUILDUP, 1.0) * 20.0

    if price_chg_pct <= 0:
        prem_comp = 15.0
    else:
        prem_comp = max(0.0, 15.0 - price_chg_pct * 1.5)

    dist_steps = abs(strike - spot) / spec.strike_step
    prox_comp = max(0.0, 15.0 - dist_steps * 1.2)

    return max(0.0, min(100.0, wall_comp + build_comp + prem_comp + prox_comp))


def _note(side: WriterSide, strike: float, spot: float) -> str:
    if side == WriterSide.CALL_WRITER:
        return f"Call writers defending {strike:.0f} (resistance ~{strike - spot:+.0f} pts)"
    return f"Put writers defending {strike:.0f} (support ~{strike - spot:+.0f} pts)"


def compute_stop_loss_zones(
    chain: OptionChain,
    writers: List[WriterSignal],
    spec: IndexSpec,
) -> List[StopLossZone]:
    """Cluster writers by side and compute the spot level that squeezes them.

    Call writers get squeezed when spot rises through their strikes; put writers
    when spot falls through theirs."""
    spot = chain.spot
    zones: List[StopLossZone] = []
    call_oi_by_strike = {r.strike: r.call.oi for r in chain.rows}
    put_oi_by_strike = {r.strike: r.put.oi for r in chain.rows}

    for side in (WriterSide.CALL_WRITER, WriterSide.PUT_WRITER):
        cohort = [w for w in writers if w.side == side]
        if not cohort:
            continue
        strikes = sorted({w.strike for w in cohort})
        # Fuel = actual OI sitting at the written strikes (contracts that would
        # have to be bought back if these writers are squeezed out).
        oi_map = call_oi_by_strike if side == WriterSide.CALL_WRITER else put_oi_by_strike
        total_oi = sum(oi_map.get(s, 0) for s in strikes)
        if total_oi <= 0:
            continue

        if side == WriterSide.CALL_WRITER:
            # Trigger = lowest written call strike above spot (first wall to break)
            above = [s for s in strikes if s >= spot]
            trigger = min(above) if above else max(strikes)
        else:
            below = [s for s in strikes if s <= spot]
            trigger = max(below) if below else min(strikes)

        distance_pct = abs(trigger - spot) / spot * 100.0
        # Pressure: bigger when trigger is close and OI is large
        proximity = max(0.0, 1.0 - distance_pct / 2.0)  # within ~2% => high
        oi_factor = min(total_oi / (STRONG_OI_BUILDUP * 2), 1.0)
        pressure = round(min(100.0, (0.6 * proximity + 0.4 * oi_factor) * 100), 1)

        zones.append(
            StopLossZone(
                side=side,
                trigger_level=trigger,
                strikes=strikes,
                total_oi=total_oi,
                squeeze_pressure=pressure,
                distance_pct=round(distance_pct, 3),
            )
        )
    return zones
