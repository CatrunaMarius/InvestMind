"""Teste pentru endpoint-urile de piață, fallback între provideri, erori și lipsa datelor fabricate."""
from __future__ import annotations

from pathlib import Path
from typing import Any
from fastapi.testclient import TestClient

from app.cache.layered_cache import LayeredCache
from app.config import Settings
from app.db.database import SQLiteDatabase
from app.main import create_app
from app.providers.base import (
    MarketDataProvider,
    ProviderUnavailableError,
    RateLimitExceededError,
    SlidingWindowRateLimiter,
    TickerNotFoundError,
    validate_ticker,
)
from app.providers.router import MarketDataService


class StubPrimaryProvider(MarketDataProvider):
    name = "yfinance"

    def __init__(self, fail_mode: str | None = None) -> None:
        self.fail_mode = fail_mode
        self.calls = 0

    def get_quote(self, ticker: str) -> dict[str, Any]:
        self.calls += 1
        symbol = validate_ticker(ticker)
        if self.fail_mode == "unavailable":
            raise ProviderUnavailableError("yfinance", "Timeout simulat")
        if self.fail_mode == "rate_limit":
            raise RateLimitExceededError("yfinance")
        if symbol == "NOPE":
            raise TickerNotFoundError(symbol, self.name)
        return {
            "ticker": symbol,
            "name": "Apple Inc.",
            "exchange": "NASDAQ",
            "sector": "Technology",
            "country": "United States",
            "currency": "USD",
            "currentPrice": 230.15,
            "previousClose": 228.40,
            "marketCapBillions": 3480.0,
            "week52Low": 164.08,
            "week52High": 237.49,
            "source": self.name,
            "lastUpdated": "2026-12-01T12:00:00Z",
        }

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        return {
            "ticker": symbol,
            "timeframe": timeframe,
            "currency": "USD",
            "points": [{"date": "2026-11-30", "close": 228.4}, {"date": "2026-12-01", "close": 230.15}],
            "source": self.name,
            "lastUpdated": "2026-12-01T12:00:00Z",
        }

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        # ROIC lipsește -> trebuie să rămână null, niciodată inventat
        return {
            "ticker": symbol,
            "descriptionRo": "Companie tehnologică.",
            "fundamentals": {
                "pe": 32.4,
                "pb": None,
                "ps": 8.9,
                "peg": None,
                "evToEbitda": 24.1,
                "roe": 145.0,
                "roic": None,
                "netMargin": 25.3,
                "debtToEquity": 1.45,
                "freeCashFlow": 108.5,
            },
            "financials": [],
            "source": self.name,
            "lastUpdated": "2026-12-01T12:00:00Z",
        }

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        return {
            "ticker": symbol,
            "dividend": {
                "paysDividend": True,
                "yieldPercent": 0.44,
                "annualDividendPerShare": 1.0,
                "payoutRatio": 15.2,
                "fcfPayoutRatio": None,
                "cagr5Y": 5.4,
                "consecutiveGrowthYears": 12,
                "frequency": "Trimestrial",
                "nextExDate": None,
                "nextPayDate": None,
                "paymentMonths": [2, 5, 8, 11],
                "history": [],
            },
            "source": self.name,
            "lastUpdated": "2026-12-01T12:00:00Z",
        }

    def search(self, query: str) -> list[dict[str, Any]]:
        return [{"ticker": "AAPL", "name": "Apple Inc.", "exchange": "NASDAQ"}]


class StubBackupProvider(MarketDataProvider):
    name = "fmp"

    def get_quote(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        return {
            "ticker": symbol,
            "name": "Apple Inc. (Backup)",
            "exchange": "NASDAQ",
            "sector": "Technology",
            "country": "United States",
            "currency": "USD",
            "currentPrice": 229.90,
            "previousClose": None,
            "marketCapBillions": None,
            "week52Low": None,
            "week52High": None,
            "source": self.name,
            "lastUpdated": "2026-12-01T12:00:00Z",
        }

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        raise ProviderUnavailableError(self.name)

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        raise ProviderUnavailableError(self.name)

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        raise ProviderUnavailableError(self.name)

    def search(self, query: str) -> list[dict[str, Any]]:
        return []


def _build_client(
    tmp_path: Path,
    providers: list[MarketDataProvider],
    max_requests: int = 60,
) -> TestClient:
    settings = Settings(
        host="127.0.0.1",
        port=8000,
        allowed_origins=["http://localhost:3000"],
        sqlite_db_path=tmp_path / "market_test.db",
        vault_key_file_path=tmp_path / ".vault.key",
        encryption_key="test-secret",
        fmp_api_key="",
        alpha_vantage_api_key="",
        finnhub_api_key="",
        cache_ttl_quote=180,
        cache_ttl_history=300,
        cache_ttl_fundamentals=86400,
        cache_ttl_dividends=86400,
        cache_ttl_search=3600,
        rate_limit_max_requests=max_requests,
        rate_limit_window_seconds=60,
    )
    db = SQLiteDatabase(settings.sqlite_db_path)
    cache = LayeredCache(
        db=db,
        ttl_by_category={
            "quote": 180,
            "history": 300,
            "fundamentals": 86400,
            "dividends": 86400,
            "search": 3600,
        },
    )
    service = MarketDataService(
        providers=providers,
        cache=cache,
        rate_limiter=SlidingWindowRateLimiter(max_requests=max_requests, window_seconds=60),
    )
    app = create_app(settings_override=settings, market_service_override=service)
    return TestClient(app)


def test_market_endpoints_cache_and_null_missing_fields(tmp_path: Path) -> None:
    primary = StubPrimaryProvider()
    client = _build_client(tmp_path, [primary])

    # Primul apel merge la provider, al doilea vine din cache
    r1 = client.get("/quote/AAPL")
    assert r1.status_code == 200
    assert r1.json()["fromCache"] is False
    assert r1.json()["currentPrice"] == 230.15

    r2 = client.get("/quote/AAPL")
    assert r2.status_code == 200
    assert r2.json()["fromCache"] is True
    assert primary.calls == 1

    # History, Fundamentals (verifică null explicit pentru valori lipsă), Dividends, Search
    rh = client.get("/history/AAPL?timeframe=1L")
    assert rh.status_code == 200
    assert len(rh.json()["points"]) == 2

    rf = client.get("/fundamentals/AAPL")
    assert rf.status_code == 200
    assert rf.json()["fundamentals"]["roic"] is None
    assert rf.json()["fundamentals"]["pb"] is None

    rd = client.get("/dividends/AAPL")
    assert rd.status_code == 200
    assert rd.json()["dividend"]["paysDividend"] is True

    rs = client.get("/search?q=Apple")
    assert rs.status_code == 200
    assert rs.json()["results"][0]["ticker"] == "AAPL"


def test_error_handling_invalid_ticker_not_found_and_rate_limit(tmp_path: Path) -> None:
    client = _build_client(tmp_path, [StubPrimaryProvider()], max_requests=2)

    # Ticker invalid -> 400
    bad = client.get("/quote/AAPL$INVALID!!")
    assert bad.status_code == 400
    assert bad.json()["code"] == "INVALID_TICKER"

    # Ticker inexistent -> 404 (consumă 1 cerere din rate limit)
    missing = client.get("/quote/NOPE")
    assert missing.status_code == 404
    assert missing.json()["code"] == "NOT_FOUND"

    # A doua cerere validă trece
    ok = client.get("/quote/AAPL")
    assert ok.status_code == 200

    # A treia cerere necacheată depășește limita de rată -> 429
    limited = client.get("/quote/MSFT")
    assert limited.status_code == 429
    assert limited.json()["code"] == "RATE_LIMIT"


def test_automatic_fallback_to_backup_provider_when_yfinance_fails(tmp_path: Path) -> None:
    client = _build_client(
        tmp_path,
        [StubPrimaryProvider(fail_mode="unavailable"), StubBackupProvider()],
    )
    res = client.get("/quote/AAPL")
    assert res.status_code == 200
    data = res.json()
    assert data["source"] == "fmp"
    assert data["currentPrice"] == 229.90
    assert data["previousClose"] is None
