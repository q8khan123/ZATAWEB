"""Market data REST endpoints (spot, candles, option chain)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, HTTPException, Query

from app.config import settings
from app.core.state import store
from app.models.schemas import Candle, OptionChain
from app.services.pipeline import pipeline

router = APIRouter(prefix="/api/market", tags=["market"])


@router.get("/symbols", response_model=List[str])
async def list_symbols() -> List[str]:
    """Configured underlyings being tracked."""
    return settings.indices


@router.get("/source")
async def data_source() -> dict:
    """Which data source is active (kite/simulation) and its token validity if applicable."""
    source_name = pipeline.source_name
    valid = False
    time_left = ""

    if source_name == "kite" and pipeline._source is not None:
        valid = getattr(pipeline._source, "_connected", False)
        
        # Calculate remaining time until 6:00 AM IST of the next calendar day
        import datetime
        tz_ist = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
        now = datetime.datetime.now(tz_ist)
        expiry = now.replace(hour=6, minute=0, second=0, microsecond=0)
        if now.hour >= 6:
            expiry += datetime.timedelta(days=1)
        delta = expiry - now
        hours, remainder = divmod(int(delta.total_seconds()), 3600)
        minutes, _ = divmod(remainder, 60)
        time_left = f"{hours}h {minutes}m"
    elif source_name == "simulation":
        valid = True
        time_left = "N/A"

    return {
        "source": source_name,
        "valid": valid,
        "time_left": time_left
    }


@router.get("/{symbol}/candles", response_model=List[Candle])
async def candles(
    symbol: str,
    limit: int = Query(500, ge=1, le=1500),
    timeframe: str = Query("1m", pattern="^(1m|5m|15m|1h|4h)$"),
) -> List[Candle]:
    sstate = store.get(symbol.upper())
    if not sstate.candles:
        raise HTTPException(404, f"No candle data yet for {symbol}")
    
    raw_candles = list(sstate.candles)
    if timeframe == "1m":
        return raw_candles[-limit:]
        
    # Resample 1m candles
    tf_map = {
        "5m": 300,
        "15m": 900,
        "1h": 3600,
        "4h": 14400,
    }
    seconds = tf_map.get(timeframe, 60)
    
    resampled = []
    current_bucket = None
    bucket_candles = []
    
    for c in raw_candles:
        bucket_time = c.time - (c.time % seconds)
        if current_bucket is None:
            current_bucket = bucket_time
        
        if bucket_time != current_bucket:
            if bucket_candles:
                resampled.append(Candle(
                    time=current_bucket,
                    open=bucket_candles[0].open,
                    high=max(x.high for x in bucket_candles),
                    low=min(x.low for x in bucket_candles),
                    close=bucket_candles[-1].close,
                    volume=sum(x.volume for x in bucket_candles)
                ))
            current_bucket = bucket_time
            bucket_candles = [c]
        else:
            bucket_candles.append(c)
            
    if bucket_candles:
        resampled.append(Candle(
            time=current_bucket,
            open=bucket_candles[0].open,
            high=max(x.high for x in bucket_candles),
            low=min(x.low for x in bucket_candles),
            close=bucket_candles[-1].close,
            volume=sum(x.volume for x in bucket_candles)
        ))
        
    return resampled[-limit:]


@router.get("/{symbol}/chain", response_model=OptionChain)
async def chain(symbol: str) -> OptionChain:
    sstate = store.get(symbol.upper())
    if sstate.latest_chain is None:
        raise HTTPException(404, f"No chain data yet for {symbol}")
    return sstate.latest_chain


@router.get("/{symbol}/option-candles")
async def option_candles(
    symbol: str,
    timeframe: str = Query("1m", pattern="^(1m|5m|15m|1h|4h)$"),
    limit: int = Query(500, ge=1, le=1500)
) -> dict:
    """Fetch and resample historical option candles for the current ATM CE and PE contracts from Kite."""
    from app.services.pipeline import pipeline
    from app.core import instruments as ins
    
    # 1. Verify we are using Kite
    if pipeline.source_name != "kite":
        return _generate_dummy_option_candles(symbol, timeframe, limit)
        
    source = pipeline._source
    meta = source._tokens.get(symbol.upper())
    if not meta:
        raise HTTPException(404, f"Symbol metadata not found for {symbol}")
        
    spot = meta.get("spot")
    if not spot:
        raise HTTPException(404, f"No spot price available for {symbol}")
        
    spec = meta["spec"]
    atm = ins.atm_strike(spot, spec.strike_step)
    
    # 2. Get tokens for ATM CE and PE
    ce_token = meta["options"].get((atm, "CE"))
    pe_token = meta["options"].get((atm, "PE"))
    
    if not ce_token or not pe_token:
        # Fallback to dummy
        return _generate_dummy_option_candles(symbol, timeframe, limit, atm)
        
    # 3. Query historical data from Kite for CE and PE
    import datetime as dt
    end = dt.datetime.now()
    start = end - dt.timedelta(days=5)
    
    try:
        ce_records = source._kite.historical_data(
            instrument_token=ce_token,
            from_date=start,
            to_date=end,
            interval="minute"
        )
        pe_records = source._kite.historical_data(
            instrument_token=pe_token,
            from_date=start,
            to_date=end,
            interval="minute"
        )
    except Exception as exc:
        # Fallback to dummy data
        return _generate_dummy_option_candles(symbol, timeframe, limit, atm)
        
    # 4. Map records to Candle model and resample
    ce_candles = [_record_to_candle(r) for r in ce_records]
    pe_candles = [_record_to_candle(r) for r in pe_records]
    
    resampled_ce = _resample_option_candles(ce_candles, timeframe)[-limit:]
    resampled_pe = _resample_option_candles(pe_candles, timeframe)[-limit:]
    
    # 5. Compute Option Stop-Loss (SL) & Take-Profit (TP) dynamically using Black-Scholes
    from app.core.pricing import bs_price, implied_vol
    
    # Parse expiry and calculate time to expiry t in years
    try:
        exp_date = dt.datetime.strptime(meta["expiry"], "%Y-%m-%d").date()
    except Exception:
        exp_date = dt.date.today() + dt.timedelta(days=2)
    today = dt.date.today()
    days = (exp_date - today).days
    t_years = max(days, 0.5) / 365.0
    
    ce_ltp = float(ce_records[-1]["close"]) if ce_records else 100.0
    pe_ltp = float(pe_records[-1]["close"]) if pe_records else 100.0
    
    # Default spot boundaries
    call_sl_spot = spot + spec.strike_step
    put_sl_spot = spot - spec.strike_step
    call_tp_spot = spot - spec.strike_step * 2
    put_tp_spot = spot + spec.strike_step * 2
    
    # Find current Stop Loss trigger levels from the latest pipeline snapshot
    sstate = store.get(symbol.upper())
    snap = sstate.latest_snapshot
    if snap:
        call_zone = next((z for z in snap.stop_loss_zones if z.side == "CALL_WRITER"), None)
        put_zone = next((z for z in snap.stop_loss_zones if z.side == "PUT_WRITER"), None)
        if call_zone:
            call_sl_spot = call_zone.trigger_level
            put_tp_spot = call_zone.trigger_level
        if put_zone:
            put_sl_spot = put_zone.trigger_level
            call_tp_spot = put_zone.trigger_level
            
    r = 0.07  # risk-free rate
    
    # Extract Implied Volatilities
    ce_vol = implied_vol(ce_ltp, spot, atm, t_years, r, is_call=True)
    pe_vol = implied_vol(pe_ltp, spot, atm, t_years, r, is_call=False)
    
    # Price Call Option at boundaries
    call_sl_prem = bs_price(call_sl_spot, atm, t_years, ce_vol, r, is_call=True)
    call_tp_prem = bs_price(call_tp_spot, atm, t_years, ce_vol, r, is_call=True)
    
    # Price Put Option at boundaries
    put_sl_prem = bs_price(put_sl_spot, atm, t_years, pe_vol, r, is_call=False)
    put_tp_prem = bs_price(put_tp_spot, atm, t_years, pe_vol, r, is_call=False)
    
    # Safety sanity checks
    if call_sl_prem <= ce_ltp:
        call_sl_prem = ce_ltp * 1.35
    if call_tp_prem >= ce_ltp or call_tp_prem <= 0:
        call_tp_prem = ce_ltp * 0.50
        
    if put_sl_prem <= pe_ltp:
        put_sl_prem = pe_ltp * 1.35
    if put_tp_prem >= pe_ltp or put_tp_prem <= 0:
        put_tp_prem = pe_ltp * 0.50
        
    return {
        "strike": atm,
        "call": resampled_ce,
        "put": resampled_pe,
        "call_sl": round(call_sl_prem, 2),
        "call_tp": round(call_tp_prem, 2),
        "put_sl": round(put_sl_prem, 2),
        "put_tp": round(put_tp_prem, 2),
    }


def _record_to_candle(r: dict) -> Candle:
    return Candle(
        time=int(r["date"].timestamp()),
        open=round(float(r["open"]), 2),
        high=round(float(r["high"]), 2),
        low=round(float(r["low"]), 2),
        close=round(float(r["close"]), 2),
        volume=float(r.get("volume", 0.0) or 0.0),
    )


def _resample_option_candles(candles: List[Candle], timeframe: str) -> List[Candle]:
    if timeframe == "1m":
        return candles
        
    tf_map = {
        "5m": 300,
        "15m": 900,
        "1h": 3600,
        "4h": 14400,
    }
    seconds = tf_map.get(timeframe, 60)
    
    resampled = []
    current_bucket = None
    bucket_candles = []
    
    for c in candles:
        bucket_time = c.time - (c.time % seconds)
        if current_bucket is None:
            current_bucket = bucket_time
        
        if bucket_time != current_bucket:
            if bucket_candles:
                resampled.append(Candle(
                    time=current_bucket,
                    open=bucket_candles[0].open,
                    high=max(x.high for x in bucket_candles),
                    low=min(x.low for x in bucket_candles),
                    close=bucket_candles[-1].close,
                    volume=sum(x.volume for x in bucket_candles)
                ))
            current_bucket = bucket_time
            bucket_candles = [c]
        else:
            bucket_candles.append(c)
            
    if bucket_candles:
        resampled.append(Candle(
            time=current_bucket,
            open=bucket_candles[0].open,
            high=max(x.high for x in bucket_candles),
            low=min(x.low for x in bucket_candles),
            close=bucket_candles[-1].close,
            volume=sum(x.volume for x in bucket_candles)
        ))
        
    return resampled


def _generate_dummy_option_candles(symbol: str, timeframe: str, limit: int, atm: float = 24000.0) -> dict:
    import time
    import math
    now = int(time.time())
    tf_map = {
        "1m": 60,
        "5m": 300,
        "15m": 900,
        "1h": 3600,
        "4h": 14400,
    }
    seconds = tf_map.get(timeframe, 60)
    
    call_candles = []
    put_candles = []
    
    for i in range(limit, 0, -1):
        ts = now - (i * seconds)
        prev_ts = ts - seconds
        
        call_val = 150 + 20 * math.sin(ts / 5000.0) + (ts % 100) / 10.0
        prev_call_val = 150 + 20 * math.sin(prev_ts / 5000.0) + (prev_ts % 100) / 10.0
        
        put_val = 120 + 20 * math.cos(ts / 5000.0) + (ts % 80) / 8.0
        prev_put_val = 120 + 20 * math.cos(prev_ts / 5000.0) + (prev_ts % 80) / 8.0
        
        c_open = prev_call_val
        c_close = call_val
        c_high = max(c_open, c_close) + 2.5
        c_low = min(c_open, c_close) - 2.5
        
        p_open = prev_put_val
        p_close = put_val
        p_high = max(p_open, p_close) + 2.5
        p_low = min(p_open, p_close) - 2.5
        
        call_candles.append(Candle(
            time=ts,
            open=round(c_open, 2),
            high=round(c_high, 2),
            low=round(c_low, 2),
            close=round(c_close, 2),
            volume=1000.0
        ))
        put_candles.append(Candle(
            time=ts,
            open=round(p_open, 2),
            high=round(p_high, 2),
            low=round(p_low, 2),
            close=round(p_close, 2),
            volume=800.0
        ))
        
    return {
        "strike": atm,
        "call": call_candles,
        "put": put_candles
    }
