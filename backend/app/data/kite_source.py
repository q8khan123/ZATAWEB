"""Zerodha Kite Connect WebSocket data source.

Uses KiteConnect (REST) to resolve instrument tokens and KiteTicker (WebSocket)
to stream live LTP + OI. KiteTicker runs its own background thread and invokes
callbacks; we cache the latest tick per token and assemble option chains in
``poll()``.

If anything goes wrong (missing creds, network, bad token) the pipeline can
fall back to the simulation source — see ``app.services.pipeline``.
"""
from __future__ import annotations

import datetime as dt
import threading
import time
from typing import Dict, List, Optional

from app.config import settings
from app.core import instruments as ins
from app.data.base import DataSource, Tick
from app.logging_config import get_logger
from app.models.schemas import (
    Candle,
    OptionChain,
    OptionLeg,
    OptionType,
    StrikeRow,
)

log = get_logger("kite")


class KiteConnectionError(RuntimeError):
    pass


class KiteSource(DataSource):
    def __init__(self, symbols: List[str]) -> None:
        super().__init__(symbols)
        self._kite = None
        self._ticker = None
        self._lock = threading.RLock()
        self._ticks: Dict[int, dict] = {}          # token -> last tick dict
        self._tokens: Dict[str, dict] = {}          # symbol -> mapping metadata
        self._candles: Dict[str, dict] = {}         # symbol -> current candle bucket
        self._connected = False

    @property
    def name(self) -> str:
        return "kite"

    # ── lifecycle ──────────────────────────────────────────────────────
    async def start(self) -> None:
        try:
            from kiteconnect import KiteConnect, KiteTicker
        except ImportError as exc:  # pragma: no cover
            raise KiteConnectionError("kiteconnect not installed") from exc

        if not settings.kite_api_key or not settings.kite_access_token:
            raise KiteConnectionError("KITE_API_KEY / KITE_ACCESS_TOKEN not set")

        self._kite = KiteConnect(api_key=settings.kite_api_key)
        self._kite.set_access_token(settings.kite_access_token)

        self._resolve_instruments()

        try:
            self._backfill_historical_candles()
        except Exception as exc:
            log.warning("Historical backfill error: %s", exc)

        all_tokens = self._all_subscription_tokens()
        if not all_tokens:
            raise KiteConnectionError("No instrument tokens resolved")

        self._ticker = KiteTicker(settings.kite_api_key, settings.kite_access_token)
        self._wire_callbacks(all_tokens)
        # KiteTicker.connect(threaded=True) spawns its own thread.
        self._ticker.connect(threaded=True)
        log.info("Kite ticker connecting for %d tokens", len(all_tokens))

    async def stop(self) -> None:
        if self._ticker is not None:
            try:
                self._ticker.close()
            except Exception:  # pragma: no cover
                pass
        self._connected = False

    # ── instrument resolution ──────────────────────────────────────────
    def _resolve_instruments(self) -> None:
        """Resolve index spot token + the option tokens around ATM."""
        nfo = self._kite.instruments("NFO")
        nse = self._kite.instruments("NSE")

        for sym in self.symbols:
            spec = ins.get_spec(sym)
            spot_token = self._find_index_token(nse, sym)
            spot = self._fetch_spot(sym) or spec.base_spot
            expiry = self._nearest_expiry(nfo, sym)
            ladder = ins.strike_ladder(spot, spec.strike_step, spec.num_strikes)
            opt_tokens: Dict[tuple[float, str], int] = {}
            for inst in nfo:
                if inst.get("name") != sym:
                    continue
                if str(inst.get("expiry")) != str(expiry):
                    continue
                strike = float(inst.get("strike", 0))
                itype = inst.get("instrument_type")  # CE / PE
                if strike in ladder and itype in ("CE", "PE"):
                    opt_tokens[(strike, itype)] = inst["instrument_token"]
            self._tokens[sym] = {
                "spot_token": spot_token,
                "spot": spot,
                "expiry": str(expiry),
                "ladder": ladder,
                "options": opt_tokens,
                "spec": spec,
            }
            log.info("Resolved %s: %d option tokens, expiry=%s", sym, len(opt_tokens), expiry)

    @staticmethod
    def _find_index_token(nse_instruments: list, sym: str) -> Optional[int]:
        # Map our short names to the exchange tradingsymbol of the index
        name_map = {
            "NIFTY": "NIFTY 50",
            "BANKNIFTY": "NIFTY BANK",
            "FINNIFTY": "NIFTY FIN SERVICE",
            "SENSEX": "SENSEX",
        }
        want = name_map.get(sym, sym)
        for inst in nse_instruments:
            if inst.get("tradingsymbol") == want or inst.get("name") == want:
                return inst["instrument_token"]
        return None

    def _fetch_spot(self, sym: str) -> Optional[float]:
        try:
            quote_key = {
                "NIFTY": "NSE:NIFTY 50",
                "BANKNIFTY": "NSE:NIFTY BANK",
                "FINNIFTY": "NSE:NIFTY FIN SERVICE",
                "SENSEX": "BSE:SENSEX",
            }.get(sym)
            if not quote_key:
                return None
            data = self._kite.ltp([quote_key])
            return float(data[quote_key]["last_price"])
        except Exception as exc:  # pragma: no cover
            log.warning("spot fetch failed for %s: %s", sym, exc)
            return None

    @staticmethod
    def _nearest_expiry(nfo_instruments: list, sym: str):
        today = dt.date.today()
        expiries = sorted(
            {
                inst["expiry"]
                for inst in nfo_instruments
                if inst.get("name") == sym and inst.get("expiry") and inst["expiry"] >= today
            }
        )
        return expiries[0] if expiries else ins.nearest_weekly_expiry()

    def _all_subscription_tokens(self) -> List[int]:
        tokens: List[int] = []
        for meta in self._tokens.values():
            if meta["spot_token"]:
                tokens.append(meta["spot_token"])
            tokens.extend(meta["options"].values())
        return list(dict.fromkeys(tokens))

    # ── websocket callbacks ─────────────────────────────────────────────
    def _wire_callbacks(self, tokens: List[int]) -> None:
        ticker = self._ticker

        def on_connect(ws, response):  # noqa: ANN001
            self._connected = True
            ws.subscribe(tokens)
            ws.set_mode(ws.MODE_FULL, tokens)  # FULL mode includes OI
            log.info("Kite ws connected, subscribed %d tokens", len(tokens))

        def on_ticks(ws, ticks):  # noqa: ANN001
            with self._lock:
                for t in ticks:
                    self._ticks[t["instrument_token"]] = t

        def on_close(ws, code, reason):  # noqa: ANN001
            self._connected = False
            log.warning("Kite ws closed: %s %s", code, reason)

        def on_error(ws, code, reason):  # noqa: ANN001
            log.error("Kite ws error: %s %s", code, reason)

        ticker.on_connect = on_connect
        ticker.on_ticks = on_ticks
        ticker.on_close = on_close
        ticker.on_error = on_error

    # ── chain assembly ──────────────────────────────────────────────────
    def _tick_for(self, token: Optional[int]) -> dict:
        if token is None:
            return {}
        with self._lock:
            return self._ticks.get(token, {})

    def _build_candle(self, sym: str, spot: float) -> Candle:
        now = int(time.time())
        bucket = now - (now % 60)
        c = self._candles.get(sym)
        if c is None or c["bucket"] != bucket:
            c = {"bucket": bucket, "open": spot, "high": spot, "low": spot}
            self._candles[sym] = c
        c["high"] = max(c["high"], spot)
        c["low"] = min(c["low"], spot)
        return Candle(
            time=bucket, open=round(c["open"], 2), high=round(c["high"], 2),
            low=round(c["low"], 2), close=round(spot, 2), volume=0.0,
        )

    def _build_chain(self, sym: str, meta: dict, spot: float) -> OptionChain:
        spec = meta["spec"]
        rows: List[StrikeRow] = []
        for strike in meta["ladder"]:
            ce_tick = self._tick_for(meta["options"].get((strike, "CE")))
            pe_tick = self._tick_for(meta["options"].get((strike, "PE")))
            rows.append(
                StrikeRow(
                    strike=strike,
                    call=self._leg_from_tick(strike, OptionType.CE, ce_tick),
                    put=self._leg_from_tick(strike, OptionType.PE, pe_tick),
                )
            )
        return OptionChain(
            symbol=sym, spot=round(spot, 2),
            atm_strike=ins.atm_strike(spot, spec.strike_step),
            timestamp=time.time(), expiry=meta["expiry"], rows=rows,
        )

    @staticmethod
    def _leg_from_tick(strike: float, opt: OptionType, tick: dict) -> OptionLeg:
        depth = tick.get("depth", {}) or {}
        buy = (depth.get("buy") or [{}])[0]
        sell = (depth.get("sell") or [{}])[0]
        return OptionLeg(
            strike=strike,
            option_type=opt,
            ltp=float(tick.get("last_price", 0.0)),
            oi=int(tick.get("oi", 0)),
            volume=int(tick.get("volume_traded", 0) or tick.get("volume", 0) or 0),
            iv=0.0,  # IV computed downstream if needed
            bid=float(buy.get("price", 0.0)),
            ask=float(sell.get("price", 0.0)),
        )

    async def poll(self) -> Dict[str, Tick]:
        from app.core.state import store
        out: Dict[str, Tick] = {}
        for sym, meta in self._tokens.items():
            spot_tick = self._tick_for(meta["spot_token"])
            sstate = store.get(sym)
            last_close = sstate.candles[-1].close if sstate.candles else None
            spot = float(spot_tick.get("last_price") or last_close or meta["spot"])
            meta["spot"] = spot
            candle = self._build_candle(sym, spot)
            chain = self._build_chain(sym, meta, spot)
            out[sym] = Tick(symbol=sym, spot=spot, candle=candle, chain=chain)
        return out

    def _backfill_historical_candles(self) -> None:
        """Fetch last 2 days of 1-minute candles for NIFTY and BANKNIFTY and populate the state store."""
        from app.core.state import store
        import datetime as dt

        end = dt.datetime.now()
        start = end - dt.timedelta(days=5)

        for sym, meta in self._tokens.items():
            spot_token = meta.get("spot_token")
            if not spot_token:
                continue
            log.info("Backfilling historical candles for %s (token=%d)", sym, spot_token)
            try:
                records = self._kite.historical_data(
                    instrument_token=spot_token,
                    from_date=start,
                    to_date=end,
                    interval="minute"
                )
                if not records:
                    continue
                sstate = store.get(sym)
                for r in records:
                    ts = int(r["date"].timestamp())
                    c = Candle(
                        time=ts,
                        open=round(float(r["open"]), 2),
                        high=round(float(r["high"]), 2),
                        low=round(float(r["low"]), 2),
                        close=round(float(r["close"]), 2),
                        volume=float(r.get("volume", 0.0) or 0.0),
                    )
                    sstate.add_candle(c)
                log.info("Successfully backfilled %d candles for %s", len(records), sym)
            except Exception as exc:
                log.warning("Failed to backfill historical candles for %s: %s", sym, exc)

