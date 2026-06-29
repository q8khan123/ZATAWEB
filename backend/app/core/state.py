"""In-process live state store.

Holds the most recent option chains, candle history and per-strike OI history
so engines can compute deltas (OI change, premium velocity, etc.). Redis is used
as a durable/shared mirror, but this store is the hot path for low latency.
"""
from __future__ import annotations

import threading
from collections import deque
from typing import Deque, Dict, List, Optional

from app.models.schemas import Candle, OptionChain, SymbolSnapshot

MAX_CANDLES = 10000
MAX_OI_HISTORY = 120  # number of chain snapshots retained per symbol


class SymbolState:
    def __init__(self, symbol: str) -> None:
        self.symbol = symbol
        self.candles: Deque[Candle] = deque(maxlen=MAX_CANDLES)
        self.chains: Deque[OptionChain] = deque(maxlen=MAX_OI_HISTORY)
        self.latest_snapshot: Optional[SymbolSnapshot] = None
        # premium history keyed by strike for velocity: {strike: deque[(ts, ce, pe)]}
        self.premium_history: Dict[float, Deque[tuple[float, float, float]]] = {}

    def add_candle(self, candle: Candle) -> None:
        # merge if same timestamp bucket (intrabar update)
        if self.candles and self.candles[-1].time == candle.time:
            self.candles[-1] = candle
        else:
            self.candles.append(candle)

    def add_chain(self, chain: OptionChain) -> None:
        self.chains.append(chain)

    @property
    def prev_chain(self) -> Optional[OptionChain]:
        return self.chains[-2] if len(self.chains) >= 2 else None

    @property
    def latest_chain(self) -> Optional[OptionChain]:
        return self.chains[-1] if self.chains else None


class StateStore:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._symbols: Dict[str, SymbolState] = {}

    def get(self, symbol: str) -> SymbolState:
        with self._lock:
            if symbol not in self._symbols:
                self._symbols[symbol] = SymbolState(symbol)
            return self._symbols[symbol]

    def symbols(self) -> List[str]:
        with self._lock:
            return list(self._symbols.keys())

    def all_snapshots(self) -> List[SymbolSnapshot]:
        with self._lock:
            return [
                s.latest_snapshot
                for s in self._symbols.values()
                if s.latest_snapshot is not None
            ]


# Singleton store
store = StateStore()
