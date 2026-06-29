"""Analytics REST endpoints (snapshot, heatmap, writers, cascade, alerts, history)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, HTTPException, Query

from app.core.state import store
from app.models.schemas import (
    Alert,
    CascadeAssessment,
    Heatmap,
    MetricsSnapshot,
    PremiumVelocity,
    StopLossZone,
    SymbolSnapshot,
    WriterSignal,
)
from app.services.alerts import alert_service
from app.services.db import database

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _snapshot_or_404(symbol: str) -> SymbolSnapshot:
    snap = store.get(symbol.upper()).latest_snapshot
    if snap is None:
        raise HTTPException(404, f"No analytics yet for {symbol}")
    return snap


@router.get("/snapshots", response_model=List[SymbolSnapshot])
async def all_snapshots() -> List[SymbolSnapshot]:
    """Latest snapshot for every tracked symbol (initial dashboard load)."""
    return store.all_snapshots()


@router.get("/{symbol}/snapshot", response_model=SymbolSnapshot)
async def snapshot(symbol: str) -> SymbolSnapshot:
    return _snapshot_or_404(symbol)


@router.get("/{symbol}/heatmap", response_model=Heatmap)
async def heatmap(symbol: str) -> Heatmap:
    return _snapshot_or_404(symbol).heatmap


@router.get("/{symbol}/metrics", response_model=MetricsSnapshot)
async def metrics(symbol: str) -> MetricsSnapshot:
    return _snapshot_or_404(symbol).metrics


@router.get("/{symbol}/writers", response_model=List[WriterSignal])
async def writers(symbol: str) -> List[WriterSignal]:
    return _snapshot_or_404(symbol).writers


@router.get("/{symbol}/stop-loss-zones", response_model=List[StopLossZone])
async def stop_loss_zones(symbol: str) -> List[StopLossZone]:
    return _snapshot_or_404(symbol).stop_loss_zones


@router.get("/{symbol}/cascade", response_model=CascadeAssessment)
async def cascade(symbol: str) -> CascadeAssessment:
    return _snapshot_or_404(symbol).cascade


@router.get("/{symbol}/premium-velocity", response_model=PremiumVelocity)
async def premium_velocity(symbol: str) -> PremiumVelocity:
    return _snapshot_or_404(symbol).premium_velocity


@router.get("/{symbol}/history")
async def history(symbol: str, limit: int = Query(200, ge=1, le=1000)) -> List[dict]:
    """Intraday metric history (requires PostgreSQL; empty otherwise)."""
    return await database.recent_metrics(symbol.upper(), limit)


@router.get("/{symbol}/premium-history")
async def premium_history(symbol: str) -> List[dict]:
    """Retrieve historical ATM Call and Put premiums from memory."""
    sstate = store.get(symbol.upper())
    history_data = []
    
    if sstate.latest_chain:
        atm = sstate.latest_chain.atm_strike
        hist = sstate.premium_history.get(atm)
        if not hist and sstate.premium_history:
            first_key = next(iter(sstate.premium_history.keys()))
            hist = sstate.premium_history[first_key]
            
        if hist:
            history_data = [
                {"time": int(ts), "call": round(ce, 2), "put": round(pe, 2)}
                for ts, ce, pe in hist
            ]
    return history_data


@router.get("/alerts", response_model=List[Alert])
async def alerts(limit: int = Query(50, ge=1, le=100)) -> List[Alert]:
    return alert_service.recent(limit)
