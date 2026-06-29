"""OI engine: OI-change attribution, PCR, Max Pain and heatmap construction."""
from __future__ import annotations

import time
from typing import Dict, List, Optional

from app.core.instruments import IndexSpec
from app.models.schemas import (
    Heatmap,
    HeatmapCell,
    MetricsSnapshot,
    OptionChain,
)


def compute_oi_changes(
    chain: OptionChain, prev: Optional[OptionChain]
) -> Dict[float, tuple[int, int]]:
    """Return {strike: (call_oi_change, put_oi_change)} vs previous chain."""
    changes: Dict[float, tuple[int, int]] = {}
    prev_map: Dict[float, tuple[int, int]] = {}
    if prev is not None:
        for row in prev.rows:
            prev_map[row.strike] = (row.call.oi, row.put.oi)
    for row in chain.rows:
        pc, pp = prev_map.get(row.strike, (row.call.oi, row.put.oi))
        changes[row.strike] = (row.call.oi - pc, row.put.oi - pp)
    return changes


def build_heatmap(chain: OptionChain, oi_changes: Dict[float, tuple[int, int]]) -> Heatmap:
    max_call = max((r.call.oi for r in chain.rows), default=1) or 1
    max_put = max((r.put.oi for r in chain.rows), default=1) or 1
    cells: List[HeatmapCell] = []
    for row in chain.rows:
        cc, pc = oi_changes.get(row.strike, (0, 0))
        cells.append(
            HeatmapCell(
                strike=row.strike,
                call_oi=row.call.oi,
                put_oi=row.put.oi,
                call_oi_change=cc,
                put_oi_change=pc,
                call_intensity=round(row.call.oi / max_call, 4),
                put_intensity=round(row.put.oi / max_put, 4),
            )
        )
    return Heatmap(
        symbol=chain.symbol,
        spot=chain.spot,
        timestamp=chain.timestamp,
        cells=cells,
        max_call_oi=max_call,
        max_put_oi=max_put,
    )


def compute_pcr(chain: OptionChain) -> tuple[float, float, int, int]:
    """Return (pcr_oi, pcr_volume, total_call_oi, total_put_oi)."""
    total_call_oi = sum(r.call.oi for r in chain.rows)
    total_put_oi = sum(r.put.oi for r in chain.rows)
    total_call_vol = sum(r.call.volume for r in chain.rows)
    total_put_vol = sum(r.put.volume for r in chain.rows)
    pcr_oi = round(total_put_oi / total_call_oi, 3) if total_call_oi else 0.0
    pcr_vol = round(total_put_vol / total_call_vol, 3) if total_call_vol else 0.0
    return pcr_oi, pcr_vol, total_call_oi, total_put_oi


def compute_max_pain(chain: OptionChain) -> float:
    """Max Pain = strike at which total option writer payout (loss to buyers)
    is minimized. We compute total intrinsic value across all strikes for each
    candidate expiry settlement price and pick the minimum."""
    strikes = [r.strike for r in chain.rows]
    call_oi = {r.strike: r.call.oi for r in chain.rows}
    put_oi = {r.strike: r.put.oi for r in chain.rows}

    best_strike = chain.atm_strike
    best_pain = float("inf")
    for settle in strikes:
        pain = 0.0
        for k in strikes:
            # Calls in the money if settle > k
            if settle > k:
                pain += (settle - k) * call_oi[k]
            # Puts in the money if settle < k
            if settle < k:
                pain += (k - settle) * put_oi[k]
        if pain < best_pain:
            best_pain = pain
            best_strike = settle
    return best_strike


def build_metrics(chain: OptionChain) -> MetricsSnapshot:
    pcr_oi, pcr_vol, tco, tpo = compute_pcr(chain)
    return MetricsSnapshot(
        symbol=chain.symbol,
        spot=chain.spot,
        timestamp=time.time(),
        pcr=pcr_oi,
        pcr_volume=pcr_vol,
        max_pain=compute_max_pain(chain),
        total_call_oi=tco,
        total_put_oi=tpo,
    )
