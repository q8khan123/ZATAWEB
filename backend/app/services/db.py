"""Optional PostgreSQL persistence for historical analytics.

Stores periodic metric snapshots (PCR, max pain, cascade probability) so the UI
can show intraday trends. Degrades gracefully when the DB is unavailable.
"""
from __future__ import annotations

import time
from typing import List, Optional

from sqlalchemy import Column, Float, Integer, String, select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import declarative_base

from app.config import settings
from app.logging_config import get_logger

log = get_logger("db")
Base = declarative_base()


class MetricHistory(Base):
    __tablename__ = "metric_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    symbol = Column(String(32), index=True)
    ts = Column(Float, index=True)
    spot = Column(Float)
    pcr = Column(Float)
    max_pain = Column(Float)
    cascade_prob = Column(Float)
    cascade_dir = Column(String(8))


class Database:
    def __init__(self) -> None:
        self._engine = None
        self._session_factory: Optional[async_sessionmaker[AsyncSession]] = None
        self._enabled = False

    async def connect(self) -> None:
        try:
            self._engine = create_async_engine(
                settings.database_url, pool_pre_ping=True, echo=False
            )
            async with self._engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            self._session_factory = async_sessionmaker(
                self._engine, expire_on_commit=False
            )
            self._enabled = True
            log.info("Connected to PostgreSQL")
        except Exception as exc:
            self._enabled = False
            log.warning("PostgreSQL unavailable (%s) — running without history", exc)

    async def close(self) -> None:
        if self._engine is not None:
            await self._engine.dispose()

    async def record_metric(
        self, symbol: str, spot: float, pcr: float, max_pain: float,
        cascade_prob: float, cascade_dir: str,
    ) -> None:
        if not self._enabled or self._session_factory is None:
            return
        try:
            async with self._session_factory() as session:
                session.add(
                    MetricHistory(
                        symbol=symbol, ts=time.time(), spot=spot, pcr=pcr,
                        max_pain=max_pain, cascade_prob=cascade_prob,
                        cascade_dir=cascade_dir,
                    )
                )
                await session.commit()
        except Exception as exc:  # pragma: no cover
            log.debug("metric record failed: %s", exc)

    async def recent_metrics(self, symbol: str, limit: int = 200) -> List[dict]:
        if not self._enabled or self._session_factory is None:
            return []
        try:
            async with self._session_factory() as session:
                stmt = (
                    select(MetricHistory)
                    .where(MetricHistory.symbol == symbol)
                    .order_by(MetricHistory.ts.desc())
                    .limit(limit)
                )
                rows = (await session.execute(stmt)).scalars().all()
                return [
                    {
                        "ts": r.ts, "spot": r.spot, "pcr": r.pcr,
                        "max_pain": r.max_pain, "cascade_prob": r.cascade_prob,
                        "cascade_dir": r.cascade_dir,
                    }
                    for r in reversed(rows)
                ]
        except Exception:  # pragma: no cover
            return []


database = Database()
