"""Realistic market simulation.

Produces a believable spot random-walk plus an option chain whose OI evolves
like real writer behaviour:
  * Writers add OI on OTM strikes while the spot is calm (premium harvesting).
  * When spot drifts toward a heavily-written strike, those writers get
    squeezed: OI starts unwinding and IV ticks up.
  * An IV smile is applied across strikes.

This lets the entire analytics stack (OI/Writer/Cascade/Velocity engines) run
end-to-end with no broker connection.
"""
from __future__ import annotations

import math
import random
import time
from dataclasses import dataclass, field
from typing import Dict, List

from app.core import instruments as ins
from app.core.pricing import bs_delta, bs_price, implied_vol
from app.data.base import DataSource, Tick
from app.models.schemas import (
    Candle,
    OptionChain,
    OptionLeg,
    OptionType,
    StrikeRow,
)

RISK_FREE = 0.065  # ~6.5% Indian risk-free


@dataclass
class _LegSim:
    oi: int = 0
    base_iv: float = 0.0


@dataclass
class _SymbolSim:
    spec: ins.IndexSpec
    spot: float
    expiry: str
    drift: float = 0.0
    candle_open: float = 0.0
    candle_high: float = 0.0
    candle_low: float = 0.0
    candle_bucket: int = 0
    legs: Dict[tuple[float, str], _LegSim] = field(default_factory=dict)


class SimulationSource(DataSource):
    def __init__(self, symbols: List[str]) -> None:
        super().__init__(symbols)
        self._sims: Dict[str, _SymbolSim] = {}
        self._rng = random.Random(42)

    @property
    def name(self) -> str:
        return "simulation"

    async def start(self) -> None:
        now = int(time.time())
        bucket = now - (now % 60)
        for sym in self.symbols:
            spec = ins.get_spec(sym)
            spot = spec.base_spot * (1 + self._rng.uniform(-0.004, 0.004))
            sim = _SymbolSim(
                spec=spec,
                spot=spot,
                expiry=ins.nearest_weekly_expiry(),
                candle_open=spot,
                candle_high=spot,
                candle_low=spot,
                candle_bucket=bucket,
            )
            self._seed_oi(sim)
            self._sims[sym] = sim
            self._backfill_candles(sym, sim, bucket)

    def _backfill_candles(self, sym: str, sim: _SymbolSim, end_bucket: int, count: int = 240) -> None:
        """Seed ``count`` historical 1-minute candles so charts render on load.

        We random-walk *backwards* from the current spot, then push the candles
        into the shared state store in chronological order. The live spot is
        restored afterwards so forward simulation continues seamlessly."""
        from app.core.state import store
        from app.models.schemas import Candle

        spec = sim.spec
        vol_scale = spec.base_spot * 0.0006
        price = sim.spot
        history: list[Candle] = []
        for i in range(count):
            bucket = end_bucket - (i + 1) * 60
            close = price
            # step backwards
            price = max(spec.base_spot * 0.6, price - self._rng.gauss(0, 1.0) * vol_scale)
            open_ = price
            high = max(open_, close) * (1 + abs(self._rng.gauss(0, 0.0003)))
            low = min(open_, close) * (1 - abs(self._rng.gauss(0, 0.0003)))
            history.append(
                Candle(
                    time=bucket, open=round(open_, 2), high=round(high, 2),
                    low=round(low, 2), close=round(close, 2),
                    volume=round(abs(self._rng.gauss(0, 1)) * 100000, 0),
                )
            )
        sstate = store.get(sym)
        for c in reversed(history):  # chronological
            sstate.add_candle(c)

    async def stop(self) -> None:  # nothing to tear down
        self._sims.clear()

    def _seed_oi(self, sim: _SymbolSim) -> None:
        """Seed an initial OI distribution shaped like a real chain.

        Heaviest written OI sits a few strikes OTM on both sides (the classic
        'OI walls'). IV follows a smile."""
        ladder = ins.strike_ladder(sim.spot, sim.spec.strike_step, sim.spec.num_strikes)
        atm = ins.atm_strike(sim.spot, sim.spec.strike_step)
        for strike in ladder:
            dist = abs(strike - atm) / sim.spec.strike_step  # in steps
            # Bell-ish OI peaking ~3-5 steps OTM
            wall = math.exp(-((dist - 4) ** 2) / 18.0)
            base = int((300_000 + self._rng.uniform(0, 120_000)) * (0.4 + wall))
            smile = 0.12 + 0.012 * dist + self._rng.uniform(-0.004, 0.004)
            # Calls dominate above ATM, puts below
            ce_factor = 1.3 if strike >= atm else 0.6
            pe_factor = 1.3 if strike <= atm else 0.6
            sim.legs[(strike, "CE")] = _LegSim(oi=int(base * ce_factor), base_iv=smile)
            sim.legs[(strike, "PE")] = _LegSim(oi=int(base * pe_factor), base_iv=smile)

    def _evolve_spot(self, sim: _SymbolSim) -> None:
        spec = sim.spec
        # Mean-reverting drift + gaussian shock scaled to index volatility
        vol_scale = spec.base_spot * 0.0006
        sim.drift = 0.85 * sim.drift + self._rng.gauss(0, 0.25)
        shock = self._rng.gauss(0, 1.0) * vol_scale + sim.drift * vol_scale * 0.6
        sim.spot = max(spec.base_spot * 0.6, sim.spot + shock)

    def _evolve_oi(self, sim: _SymbolSim) -> None:
        atm = ins.atm_strike(sim.spot, sim.spec.strike_step)
        step = sim.spec.strike_step
        for (strike, opt), leg in sim.legs.items():
            dist_steps = (strike - atm) / step
            adist = abs(dist_steps)
            # Squeeze: spot near a written strike -> writers reduce OI, IV up
            squeeze = math.exp(-(adist ** 2) / 2.5)
            if opt == "CE":
                # Call writers comfortable when strike well above spot
                comfort = 1.0 if strike > sim.spot else -1.0
            else:
                comfort = 1.0 if strike < sim.spot else -1.0
            # Comfortable -> add OI; uncomfortable/squeezed -> unwind
            base_flow = comfort * (1 - squeeze) * self._rng.uniform(200, 1400)
            squeeze_unwind = -squeeze * self._rng.uniform(0, 2500)
            leg.oi = max(1000, int(leg.oi + base_flow + squeeze_unwind))
            # IV rises with squeeze and as expiry nears via base
            leg.base_iv = max(0.05, leg.base_iv + squeeze * 0.0006 + self._rng.uniform(-0.0008, 0.0008))

    def _build_chain(self, sym: str, sim: _SymbolSim) -> OptionChain:
        spec = sim.spec
        atm = ins.atm_strike(sim.spot, spec.strike_step)
        t = ins.time_to_expiry_years(sim.expiry)
        ladder = ins.strike_ladder(sim.spot, spec.strike_step, spec.num_strikes)
        rows: List[StrikeRow] = []
        for strike in ladder:
            ce_sim = sim.legs.get((strike, "CE"))
            pe_sim = sim.legs.get((strike, "PE"))
            if ce_sim is None:
                ce_sim = _LegSim(oi=50_000, base_iv=0.14)
                sim.legs[(strike, "CE")] = ce_sim
            if pe_sim is None:
                pe_sim = _LegSim(oi=50_000, base_iv=0.14)
                sim.legs[(strike, "PE")] = pe_sim

            ce_px = bs_price(sim.spot, strike, t, ce_sim.base_iv, RISK_FREE, True)
            pe_px = bs_price(sim.spot, strike, t, pe_sim.base_iv, RISK_FREE, False)
            ce_iv = implied_vol(ce_px, sim.spot, strike, t, RISK_FREE, True) * 100
            pe_iv = implied_vol(pe_px, sim.spot, strike, t, RISK_FREE, False) * 100
            ce_delta = bs_delta(sim.spot, strike, t, ce_sim.base_iv, RISK_FREE, True)
            pe_delta = bs_delta(sim.spot, strike, t, pe_sim.base_iv, RISK_FREE, False)

            vol_c = int(abs(self._rng.gauss(0, 1)) * ce_sim.oi * 0.04)
            vol_p = int(abs(self._rng.gauss(0, 1)) * pe_sim.oi * 0.04)

            rows.append(
                StrikeRow(
                    strike=strike,
                    call=OptionLeg(
                        strike=strike, option_type=OptionType.CE,
                        ltp=round(ce_px, 2), oi=ce_sim.oi, volume=vol_c,
                        iv=round(ce_iv, 2), delta=round(ce_delta, 3),
                        bid=round(ce_px * 0.998, 2), ask=round(ce_px * 1.002, 2),
                    ),
                    put=OptionLeg(
                        strike=strike, option_type=OptionType.PE,
                        ltp=round(pe_px, 2), oi=pe_sim.oi, volume=vol_p,
                        iv=round(pe_iv, 2), delta=round(pe_delta, 3),
                        bid=round(pe_px * 0.998, 2), ask=round(pe_px * 1.002, 2),
                    ),
                )
            )
        return OptionChain(
            symbol=sym, spot=round(sim.spot, 2), atm_strike=atm,
            timestamp=time.time(), expiry=sim.expiry, rows=rows,
        )

    def _build_candle(self, sim: _SymbolSim) -> Candle:
        now = int(time.time())
        bucket = now - (now % 60)
        if bucket != sim.candle_bucket:
            sim.candle_bucket = bucket
            sim.candle_open = sim.spot
            sim.candle_high = sim.spot
            sim.candle_low = sim.spot
        sim.candle_high = max(sim.candle_high, sim.spot)
        sim.candle_low = min(sim.candle_low, sim.spot)
        return Candle(
            time=sim.candle_bucket,
            open=round(sim.candle_open, 2),
            high=round(sim.candle_high, 2),
            low=round(sim.candle_low, 2),
            close=round(sim.spot, 2),
            volume=round(abs(self._rng.gauss(0, 1)) * 100000, 0),
        )

    async def poll(self) -> Dict[str, Tick]:
        out: Dict[str, Tick] = {}
        for sym, sim in self._sims.items():
            self._evolve_spot(sim)
            self._evolve_oi(sim)
            candle = self._build_candle(sim)
            chain = self._build_chain(sym, sim)
            out[sym] = Tick(symbol=sym, spot=sim.spot, candle=candle, chain=chain)
        return out
