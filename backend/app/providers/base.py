"""Interfață abstractă pentru providerii de date financiare și excepții de domeniu."""
from __future__ import annotations

import re
import threading
import time
from abc import ABC, abstractmethod
from typing import Any

VALID_TICKER_REGEX = re.compile(r"^[A-Z0-9.\-^=]{1,16}$")


class ProviderError(Exception):
    """Eroare de bază pentru sursele de date financiare."""

    def __init__(self, message: str, code: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class InvalidTickerError(ProviderError):
    def __init__(self, ticker: str) -> None:
        super().__init__(
            f"Simbolul bursier '{ticker}' este invalid. Folosește litere, cifre, punct sau cratimă (ex. AAPL, TLV.RO).",
            code="INVALID_TICKER",
            status_code=400,
        )


class TickerNotFoundError(ProviderError):
    def __init__(self, ticker: str, source: str) -> None:
        super().__init__(
            f"Nu au fost găsite date reale pentru simbolul {ticker} în sursa {source}.",
            code="NOT_FOUND",
            status_code=404,
        )


class RateLimitExceededError(ProviderError):
    def __init__(self, source: str) -> None:
        super().__init__(
            f"Limita de cereri pentru {source} a fost atinsă. Încearcă din nou în câteva momente.",
            code="RATE_LIMIT",
            status_code=429,
        )


class ProviderUnavailableError(ProviderError):
    def __init__(self, source: str, detail: str = "") -> None:
        msg = f"Sursa de date {source} este indisponibilă momentan."
        if detail:
            msg = f"{msg} ({detail})"
        super().__init__(msg, code="UPSTREAM_UNAVAILABLE", status_code=503)


class ProviderNotConfiguredError(ProviderError):
    def __init__(self, source: str) -> None:
        super().__init__(
            f"Sursa de rezervă {source} nu are o cheie API configurată.",
            code="PROVIDER_NOT_CONFIGURED",
            status_code=503,
        )


def validate_ticker(raw_ticker: str) -> str:
    cleaned = (raw_ticker or "").strip().upper()
    if not VALID_TICKER_REGEX.match(cleaned):
        raise InvalidTickerError(raw_ticker)
    return cleaned


class SlidingWindowRateLimiter:
    """Protecție simplă împotriva depășirii limitei de cereri per fereastră de timp."""

    def __init__(self, max_requests: int = 60, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._timestamps: list[float] = []
        self._lock = threading.RLock()

    def consume(self, source_name: str) -> None:
        now = time.time()
        with self._lock:
            self._timestamps = [
                ts for ts in self._timestamps if now - ts < self.window_seconds
            ]
            if len(self._timestamps) >= self.max_requests:
                raise RateLimitExceededError(source_name)
            self._timestamps.append(now)


class MarketDataProvider(ABC):
    """Contract comun pentru yfinance, FMP, Alpha Vantage și Finnhub."""

    name: str

    @abstractmethod
    def get_quote(self, ticker: str) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def get_dividends(self, ticker: str) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def search(self, query: str) -> list[dict[str, Any]]:
        raise NotImplementedError
