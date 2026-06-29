"""Abstract data source interface.

A data source is responsible for producing, for each tracked symbol on every
tick: a spot price, an OHLC candle update, and a full option-chain snapshot.
Concrete implementations: SimulationSource, KiteSource.
"""
from __future__ import annotations

import abc
from typing import Dict, List

from app.models.schemas import Candle, OptionChain


class Tick:
    """One produced unit of market data for a symbol."""

    __slots__ = ("symbol", "spot", "candle", "chain")

    def __init__(self, symbol: str, spot: float, candle: Candle, chain: OptionChain) -> None:
        self.symbol = symbol
        self.spot = spot
        self.candle = candle
        self.chain = chain


class DataSource(abc.ABC):
    """Common contract for all market data providers."""

    def __init__(self, symbols: List[str]) -> None:
        self.symbols = symbols

    @abc.abstractmethod
    async def start(self) -> None:
        """Initialize connections / seed state."""

    @abc.abstractmethod
    async def stop(self) -> None:
        """Tear down connections."""

    @abc.abstractmethod
    async def poll(self) -> Dict[str, Tick]:
        """Return the latest tick per symbol. Called once per pipeline cycle."""

    @property
    @abc.abstractmethod
    def name(self) -> str:
        ...
