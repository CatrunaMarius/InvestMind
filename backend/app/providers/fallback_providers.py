"""Provideri de rezervă interschimbabili: Financial Modeling Prep, Alpha Vantage și Finnhub."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

import httpx

from app.providers.base import (
    MarketDataProvider,
    ProviderNotConfiguredError,
    ProviderUnavailableError,
    RateLimitExceededError,
    TickerNotFoundError,
    validate_ticker,
)


def _num_or_none(val: Any) -> float | None:
    if val is None or isinstance(val, bool) or val in ("None", "-", ""):
        return None
    try:
        parsed = float(val)
        return parsed if parsed == parsed else None
    except (TypeError, ValueError):
        return None


def _norm_currency(raw: Any) -> str:
    val = str(raw or "").upper().strip()
    return val if val in ("USD", "EUR", "RON") else "USD"


class FMPProvider(MarketDataProvider):
    """Backup provider Financial Modeling Prep (FMP)."""

    name = "fmp"

    def __init__(self, key_resolver: Callable[[], str | None]) -> None:
        self._resolve_key = key_resolver

    def _key(self) -> str:
        k = (self._resolve_key() or "").strip()
        if not k:
            raise ProviderNotConfiguredError("Financial Modeling Prep (FMP)")
        return k

    def _get_json(self, url: str) -> Any:
        try:
            with httpx.Client(timeout=8.0) as client:
                res = client.get(url)
        except httpx.HTTPError as exc:
            raise ProviderUnavailableError("FMP", str(exc)[:120]) from exc

        if res.status_code == 429:
            raise RateLimitExceededError("Financial Modeling Prep (FMP)")
        if res.status_code >= 500:
            raise ProviderUnavailableError("FMP", f"HTTP {res.status_code}")
        if res.status_code != 200:
            raise ProviderUnavailableError("FMP", f"HTTP {res.status_code}")
        return res.json()

    def get_quote(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        key = self._key()
        data = self._get_json(
            f"https://financialmodelingprep.com/api/v3/profile/{symbol}?apikey={key}"
        )
        if not isinstance(data, list) or not data:
            raise TickerNotFoundError(symbol, self.name)
        item = data[0]
        price = _num_or_none(item.get("price"))
        changes = _num_or_none(item.get("changes"))
        mkt_cap = _num_or_none(item.get("mktCap"))
        return {
            "ticker": symbol,
            "name": str(item.get("companyName") or symbol),
            "exchange": str(item.get("exchangeShortName") or "") or None,
            "sector": str(item.get("sector") or "") or None,
            "country": str(item.get("country") or "") or None,
            "currency": _norm_currency(item.get("currency")),
            "currentPrice": price,
            "previousClose": (price - changes) if (price is not None and changes is not None) else None,
            "marketCapBillions": round(mkt_cap / 1e9, 3) if mkt_cap is not None else None,
            "week52Low": None,
            "week52High": None,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        key = self._key()
        data = self._get_json(
            f"https://financialmodelingprep.com/api/v3/historical-price-full/{symbol}?serietype=line&apikey={key}"
        )
        hist = data.get("historical") if isinstance(data, dict) else None
        if not isinstance(hist, list) or not hist:
            raise TickerNotFoundError(symbol, self.name)
        limit_map = {"1L": 22, "6L": 130, "1A": 252, "5A": 1260, "MAX": 3000}
        limit = limit_map.get(timeframe.upper(), 252)
        sliced = list(reversed(hist[:limit]))
        points = [
            {"date": str(r["date"])[:10], "close": float(r["close"])}
            for r in sliced
            if r.get("date") and _num_or_none(r.get("close")) is not None
        ]
        if not points:
            raise TickerNotFoundError(symbol, self.name)
        return {
            "ticker": symbol,
            "timeframe": timeframe.upper() if timeframe.upper() in limit_map else "1A",
            "currency": "USD",
            "points": points,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        key = self._key()
        ratios = self._get_json(
            f"https://financialmodelingprep.com/api/v3/ratios-ttm/{symbol}?apikey={key}"
        )
        if not isinstance(ratios, list) or not ratios:
            raise TickerNotFoundError(symbol, self.name)
        r = ratios[0]
        roe_raw = _num_or_none(r.get("returnOnEquityTTM"))
        roic_raw = _num_or_none(r.get("returnOnCapitalEmployedTTM"))
        margin_raw = _num_or_none(r.get("netProfitMarginTTM"))
        return {
            "ticker": symbol,
            "descriptionRo": None,
            "fundamentals": {
                "pe": _num_or_none(r.get("peRatioTTM")),
                "pb": _num_or_none(r.get("priceToBookRatioTTM")),
                "ps": _num_or_none(r.get("priceToSalesRatioTTM")),
                "peg": _num_or_none(r.get("pegRatioTTM")),
                "evToEbitda": _num_or_none(r.get("enterpriseValueMultipleTTM")),
                "roe": round(roe_raw * 100, 2) if roe_raw is not None else None,
                "roic": round(roic_raw * 100, 2) if roic_raw is not None else None,
                "netMargin": round(margin_raw * 100, 2) if margin_raw is not None else None,
                "debtToEquity": _num_or_none(r.get("debtEquityRatioTTM")),
                "freeCashFlow": None,
            },
            "financials": [],
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        key = self._key()
        data = self._get_json(
            f"https://financialmodelingprep.com/api/v3/historical-price-full/stock_dividend/{symbol}?apikey={key}"
        )
        hist = data.get("historical") if isinstance(data, dict) else None
        if not isinstance(hist, list):
            raise TickerNotFoundError(symbol, self.name)
        records = [
            {
                "exDate": str(r.get("date"))[:10],
                "payDate": str(r.get("paymentDate") or r.get("date"))[:10],
                "amountPerShare": float(r["dividend"]),
                "currency": "USD",
            }
            for r in hist[:20]
            if r.get("date") and _num_or_none(r.get("dividend"))
        ]
        return {
            "ticker": symbol,
            "dividend": {
                "paysDividend": len(records) > 0,
                "yieldPercent": None,
                "annualDividendPerShare": None,
                "payoutRatio": None,
                "fcfPayoutRatio": None,
                "cagr5Y": None,
                "consecutiveGrowthYears": None,
                "frequency": None,
                "nextExDate": None,
                "nextPayDate": None,
                "paymentMonths": [],
                "history": records,
            },
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def search(self, query: str) -> list[dict[str, Any]]:
        key = self._key()
        cleaned = (query or "").strip()
        if not cleaned:
            return []
        data = self._get_json(
            f"https://financialmodelingprep.com/api/v3/search?query={cleaned}&limit=10&apikey={key}"
        )
        if not isinstance(data, list):
            return []
        return [
            {
                "ticker": str(item.get("symbol") or "").upper(),
                "name": str(item.get("name") or item.get("symbol") or ""),
                "exchange": str(item.get("exchangeShortName") or "") or None,
                "sector": None,
                "country": None,
                "quoteType": "EQUITY",
            }
            for item in data
            if item.get("symbol")
        ]


class AlphaVantageProvider(MarketDataProvider):
    """Backup provider Alpha Vantage."""

    name = "alphavantage"

    def __init__(self, key_resolver: Callable[[], str | None]) -> None:
        self._resolve_key = key_resolver

    def _key(self) -> str:
        k = (self._resolve_key() or "").strip()
        if not k:
            raise ProviderNotConfiguredError("Alpha Vantage")
        return k

    def _query(self, params: dict[str, str]) -> dict[str, Any]:
        params["apikey"] = self._key()
        try:
            with httpx.Client(timeout=8.0) as client:
                res = client.get("https://www.alphavantage.co/query", params=params)
        except httpx.HTTPError as exc:
            raise ProviderUnavailableError("Alpha Vantage", str(exc)[:120]) from exc

        if res.status_code == 429:
            raise RateLimitExceededError("Alpha Vantage")
        if res.status_code != 200:
            raise ProviderUnavailableError("Alpha Vantage", f"HTTP {res.status_code}")
        payload = res.json()
        if isinstance(payload, dict) and (payload.get("Note") or payload.get("Information")):
            raise RateLimitExceededError("Alpha Vantage")
        return payload if isinstance(payload, dict) else {}

    def get_quote(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        data = self._query({"function": "GLOBAL_QUOTE", "symbol": symbol})
        gq = data.get("Global Quote") or {}
        price = _num_or_none(gq.get("05. price"))
        if price is None:
            raise TickerNotFoundError(symbol, self.name)
        return {
            "ticker": symbol,
            "name": symbol,
            "exchange": None,
            "sector": None,
            "country": None,
            "currency": "USD",
            "currentPrice": price,
            "previousClose": _num_or_none(gq.get("08. previous close")),
            "marketCapBillions": None,
            "week52Low": None,
            "week52High": None,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        data = self._query({"function": "TIME_SERIES_DAILY", "symbol": symbol})
        series = data.get("Time Series (Daily)")
        if not isinstance(series, dict) or not series:
            raise TickerNotFoundError(symbol, self.name)
        points = [
            {"date": d, "close": float(v["4. close"])}
            for d, v in sorted(series.items())
            if _num_or_none(v.get("4. close")) is not None
        ]
        return {
            "ticker": symbol,
            "timeframe": "1A",
            "currency": "USD",
            "points": points,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        data = self._query({"function": "OVERVIEW", "symbol": symbol})
        if not data.get("Symbol"):
            raise TickerNotFoundError(symbol, self.name)
        roe = _num_or_none(data.get("ReturnOnEquityTTM"))
        margin = _num_or_none(data.get("ProfitMargin"))
        return {
            "ticker": symbol,
            "descriptionRo": str(data.get("Description") or "") or None,
            "fundamentals": {
                "pe": _num_or_none(data.get("PERatio")),
                "pb": _num_or_none(data.get("PriceToBookRatio")),
                "ps": _num_or_none(data.get("PriceToSalesRatioTTM")),
                "peg": _num_or_none(data.get("PEGRatio")),
                "evToEbitda": _num_or_none(data.get("EVToEBITDA")),
                "roe": round(roe * 100, 2) if roe is not None else None,
                "roic": None,
                "netMargin": round(margin * 100, 2) if margin is not None else None,
                "debtToEquity": None,
                "freeCashFlow": None,
            },
            "financials": [],
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        data = self._query({"function": "OVERVIEW", "symbol": symbol})
        if not data.get("Symbol"):
            raise TickerNotFoundError(symbol, self.name)
        dps = _num_or_none(data.get("DividendPerShare"))
        div_yield = _num_or_none(data.get("DividendYield"))
        return {
            "ticker": symbol,
            "dividend": {
                "paysDividend": (dps or 0) > 0,
                "yieldPercent": round(div_yield * 100, 2) if div_yield is not None else None,
                "annualDividendPerShare": dps,
                "payoutRatio": None,
                "fcfPayoutRatio": None,
                "cagr5Y": None,
                "consecutiveGrowthYears": None,
                "frequency": None,
                "nextExDate": data.get("ExDividendDate") if data.get("ExDividendDate") != "None" else None,
                "nextPayDate": data.get("DividendDate") if data.get("DividendDate") != "None" else None,
                "paymentMonths": [],
                "history": [],
            },
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def search(self, query: str) -> list[dict[str, Any]]:
        cleaned = (query or "").strip()
        if not cleaned:
            return []
        data = self._query({"function": "SYMBOL_SEARCH", "keywords": cleaned})
        matches = data.get("bestMatches") or []
        return [
            {
                "ticker": str(m.get("1. symbol") or "").upper(),
                "name": str(m.get("2. name") or ""),
                "exchange": str(m.get("4. region") or "") or None,
                "sector": None,
                "country": str(m.get("4. region") or "") or None,
                "quoteType": str(m.get("3. type") or "") or None,
            }
            for m in matches
            if m.get("1. symbol")
        ]


class FinnhubProvider(MarketDataProvider):
    """Backup provider Finnhub."""

    name = "finnhub"

    def __init__(self, key_resolver: Callable[[], str | None]) -> None:
        self._resolve_key = key_resolver

    def _key(self) -> str:
        k = (self._resolve_key() or "").strip()
        if not k:
            raise ProviderNotConfiguredError("Finnhub")
        return k

    def _get(self, path: str, params: dict[str, str]) -> Any:
        params["token"] = self._key()
        try:
            with httpx.Client(timeout=8.0) as client:
                res = client.get(f"https://finnhub.io/api/v1{path}", params=params)
        except httpx.HTTPError as exc:
            raise ProviderUnavailableError("Finnhub", str(exc)[:120]) from exc

        if res.status_code == 429:
            raise RateLimitExceededError("Finnhub")
        if res.status_code != 200:
            raise ProviderUnavailableError("Finnhub", f"HTTP {res.status_code}")
        return res.json()

    def get_quote(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        profile = self._get("/stock/profile2", {"symbol": symbol})
        quote = self._get("/quote", {"symbol": symbol})
        price = _num_or_none(quote.get("c")) if isinstance(quote, dict) else None
        if not isinstance(profile, dict) or (not profile.get("ticker") and price is None):
            raise TickerNotFoundError(symbol, self.name)
        mkt_cap = _num_or_none(profile.get("marketCapitalization"))
        return {
            "ticker": symbol,
            "name": str(profile.get("name") or symbol),
            "exchange": str(profile.get("exchange") or "") or None,
            "sector": str(profile.get("finnhubIndustry") or "") or None,
            "country": str(profile.get("country") or "") or None,
            "currency": _norm_currency(profile.get("currency")),
            "currentPrice": price,
            "previousClose": _num_or_none(quote.get("pc")) if isinstance(quote, dict) else None,
            "marketCapBillions": round(mkt_cap / 1000, 3) if mkt_cap is not None else None,
            "week52Low": None,
            "week52High": None,
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        raise ProviderUnavailableError("Finnhub", "Istoric indisponibil pe planul gratuit")

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        data = self._get("/stock/metric", {"symbol": symbol, "metric": "all"})
        m = data.get("metric") if isinstance(data, dict) else None
        if not isinstance(m, dict) or not m:
            raise TickerNotFoundError(symbol, self.name)
        return {
            "ticker": symbol,
            "descriptionRo": None,
            "fundamentals": {
                "pe": _num_or_none(m.get("peTTM")),
                "pb": _num_or_none(m.get("pbQuarterly")),
                "ps": _num_or_none(m.get("psTTM")),
                "peg": None,
                "evToEbitda": None,
                "roe": _num_or_none(m.get("roeTTM")),
                "roic": _num_or_none(m.get("roicTTM")),
                "netMargin": _num_or_none(m.get("netProfitMarginTTM")),
                "debtToEquity": _num_or_none(m.get("totalDebt/totalEquityQuarterly")),
                "freeCashFlow": None,
            },
            "financials": [],
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        data = self._get("/stock/metric", {"symbol": symbol, "metric": "all"})
        m = data.get("metric") if isinstance(data, dict) else None
        if not isinstance(m, dict):
            raise TickerNotFoundError(symbol, self.name)
        div_yield = _num_or_none(m.get("dividendYieldIndicatedAnnual"))
        dps = _num_or_none(m.get("dividendPerShareAnnual"))
        return {
            "ticker": symbol,
            "dividend": {
                "paysDividend": (dps or 0) > 0 or (div_yield or 0) > 0,
                "yieldPercent": div_yield,
                "annualDividendPerShare": dps,
                "payoutRatio": _num_or_none(m.get("payoutRatioAnnual")),
                "fcfPayoutRatio": None,
                "cagr5Y": _num_or_none(m.get("dividendGrowthRate5Y")),
                "consecutiveGrowthYears": None,
                "frequency": None,
                "nextExDate": None,
                "nextPayDate": None,
                "paymentMonths": [],
                "history": [],
            },
            "source": self.name,
            "lastUpdated": datetime.now(timezone.utc).isoformat(),
        }

    def search(self, query: str) -> list[dict[str, Any]]:
        cleaned = (query or "").strip()
        if not cleaned:
            return []
        data = self._get("/search", {"q": cleaned})
        items = data.get("result") if isinstance(data, dict) else []
        return [
            {
                "ticker": str(item.get("symbol") or "").upper(),
                "name": str(item.get("description") or item.get("symbol") or ""),
                "exchange": None,
                "sector": None,
                "country": None,
                "quoteType": str(item.get("type") or "") or None,
            }
            for item in (items or [])[:10]
            if item.get("symbol")
        ]
