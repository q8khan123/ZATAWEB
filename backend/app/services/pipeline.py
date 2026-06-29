"""Pipeline: the heartbeat of the platform.

On every tick it:
  1. Polls the active data source (Kite or simulation).
  2. Runs the OI, Writer, Cascade and Premium-Velocity engines.
  3. Assembles a SymbolSnapshot and stores it (memory + Redis).
  4. Broadcasts the snapshot over WebSocket.
  5. Evaluates alerts and broadcasts/persists them.
"""
from __future__ import annotations

import asyncio
from typing import Optional

from app.config import settings
from app.core import instruments as ins
from app.core.state import store
from app.data.base import DataSource
from app.data.simulation import SimulationSource
from app.engines import cascade_engine, oi_engine, premium_velocity, writer_engine
from app.logging_config import get_logger
from app.models.schemas import SymbolSnapshot
from app.services.alerts import alert_service
from app.services.broadcaster import broadcaster
from app.services.db import database
from app.services.redis_client import redis_mirror

log = get_logger("pipeline")


class Pipeline:
    def __init__(self) -> None:
        self._task: Optional[asyncio.Task] = None
        self._source: Optional[DataSource] = None
        self._running = False
        self._persist_counter = 0

    @property
    def source_name(self) -> str:
        return self._source.name if self._source else "none"

    async def _build_source(self) -> DataSource:
        symbols = settings.indices
        if settings.use_kite:
            from app.data.kite_source import KiteSource

            src = KiteSource(symbols)
            await src.start()
            log.info("Using Kite data source")
            return src
        src = SimulationSource(symbols)
        await src.start()
        log.info("Using simulation data source")
        return src

    async def start(self) -> None:
        if self._running:
            return
        self._source = await self._build_source()
        self._running = True
        self._task = asyncio.create_task(self._run(), name="pipeline")
        log.info("Pipeline started (source=%s, interval=%.2fs)", self.source_name, settings.tick_interval)

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
        if self._source:
            await self._source.stop()
        log.info("Pipeline stopped")

    async def _run(self) -> None:
        while self._running:
            cycle_start = asyncio.get_event_loop().time()
            try:
                await self._cycle()
            except Exception as exc:  # never let the loop die
                log.exception("pipeline cycle error: %s", exc)
            elapsed = asyncio.get_event_loop().time() - cycle_start
            await asyncio.sleep(max(0.0, settings.tick_interval - elapsed))

    async def _cycle(self) -> None:
        assert self._source is not None
        ticks = await self._source.poll()
        self._persist_counter += 1

        for sym, tick in ticks.items():
            spec = ins.get_spec(sym)
            sstate = store.get(sym)
            sstate.add_candle(tick.candle)
            sstate.add_chain(tick.chain)

            prev_chain = sstate.prev_chain
            chain = tick.chain

            # ── engines ──
            oi_changes = oi_engine.compute_oi_changes(chain, prev_chain)
            heatmap = oi_engine.build_heatmap(chain, oi_changes)
            metrics = oi_engine.build_metrics(chain)
            writers = writer_engine.detect_writers(chain, prev_chain, oi_changes, spec)
            zones = writer_engine.compute_stop_loss_zones(chain, writers, spec)
            cascade = cascade_engine.assess_cascade(chain, prev_chain, zones, metrics)
            pv = premium_velocity.track_velocity(sstate, chain)

            snapshot = SymbolSnapshot(
                symbol=sym,
                spot=chain.spot,
                timestamp=chain.timestamp,
                candle=tick.candle,
                metrics=metrics,
                heatmap=heatmap,
                writers=writers,
                stop_loss_zones=zones,
                cascade=cascade,
                premium_velocity=pv,
            )
            sstate.latest_snapshot = snapshot

            payload = snapshot.model_dump()
            await redis_mirror.set_snapshot(sym, payload)
            await broadcaster.broadcast({"type": "snapshot", "payload": payload})

            # ── alerts ──
            for alert in alert_service.evaluate(snapshot):
                await broadcaster.broadcast(
                    {"type": "alert", "payload": alert.model_dump()}
                )

            # ── persistence (every ~10 cycles) ──
            if self._persist_counter % 10 == 0:
                await database.record_metric(
                    sym, chain.spot, metrics.pcr, metrics.max_pain,
                    cascade.probability, cascade.direction,
                )


pipeline = Pipeline()
