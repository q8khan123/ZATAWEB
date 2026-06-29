"""Optional Redis mirror for live snapshots.

Redis is used as a shared cache so multiple API workers (or a restarted
process) can serve the latest snapshot instantly. The platform runs fine
without Redis — all calls degrade gracefully to no-ops.
"""
from __future__ import annotations

from typing import Optional

import orjson

from app.config import settings
from app.logging_config import get_logger

log = get_logger("redis")


class RedisMirror:
    def __init__(self) -> None:
        self._client = None
        self._enabled = False

    async def connect(self) -> None:
        try:
            import redis.asyncio as aioredis

            self._client = aioredis.from_url(
                settings.redis_url, encoding="utf-8", decode_responses=False
            )
            await self._client.ping()
            self._enabled = True
            log.info("Connected to Redis at %s", settings.redis_url)
        except Exception as exc:  # graceful degradation
            self._enabled = False
            log.warning("Redis unavailable (%s) — running without cache", exc)

    async def close(self) -> None:
        if self._client is not None:
            try:
                await self._client.aclose()
            except Exception:
                pass

    async def set_snapshot(self, symbol: str, payload: dict) -> None:
        if not self._enabled:
            return
        try:
            await self._client.set(
                f"whp:snapshot:{symbol}", orjson.dumps(payload), ex=300
            )
        except Exception as exc:  # pragma: no cover
            log.debug("redis set failed: %s", exc)

    async def get_snapshot(self, symbol: str) -> Optional[dict]:
        if not self._enabled:
            return None
        try:
            raw = await self._client.get(f"whp:snapshot:{symbol}")
            return orjson.loads(raw) if raw else None
        except Exception:  # pragma: no cover
            return None


redis_mirror = RedisMirror()
