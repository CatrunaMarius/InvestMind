"""Router de provideri cu fallback automat, rate-limiting și cache L1+L2."""
from __future__ import annotations

from typing import Any, Callable

from app.cache.layered_cache import LayeredCache
from app.providers.base import (
    InvalidTickerError,
    MarketDataProvider,
    ProviderError,
    ProviderNotConfiguredError,
    ProviderUnavailableError,
    RateLimitExceededError,
    SlidingWindowRateLimiter,
    TickerNotFoundError,
    validate_ticker,
)


class MarketDataService:
    """
    Orchestrază providerul principal (yfinance) și providerii de rezervă (FMP, Alpha Vantage, Finnhub),
    aplicând cache L1+L2 cu TTL diferențiat și protecție împotriva erorilor.
    """

    def __init__(
        self,
        providers: list[MarketDataProvider],
        cache: LayeredCache,
        rate_limiter: SlidingWindowRateLimiter,
    ) -> None:
        self.providers = providers
        self.cache = cache
        self.rate_limiter = rate_limiter

    def _fetch_with_cache_and_fallback(
        self,
        cache_key: str,
        category: str,
        fetcher: Callable[[MarketDataProvider], dict[str, Any]],
    ) -> dict[str, Any]:
        cached = self.cache.get(cache_key)
        if cached is not None:
            result = dict(cached.payload)
            result["fromCache"] = True
            result["lastUpdated"] = cached.stored_at
            result["source"] = cached.source
            return result

        self.rate_limiter.consume("InvestMind API")

        last_error: ProviderError | None = None
        for provider in self.providers:
            try:
                payload = fetcher(provider)
                stored_at = self.cache.set(
                    cache_key=cache_key,
                    category=category,
                    payload=payload,
                    source=provider.name,
                )
                result = dict(payload)
                result["fromCache"] = False
                result["lastUpdated"] = stored_at
                result["source"] = provider.name
                return result
            except InvalidTickerError:
                raise
            except ProviderNotConfiguredError:
                # Providerul de rezervă nu are cheie configurată; continuăm lanțul
                continue
            except (RateLimitExceededError, ProviderUnavailableError, TickerNotFoundError) as exc:
                last_error = exc
                continue

        if last_error is not None:
            raise last_error
        raise ProviderUnavailableError("yfinance", "Nicio sursă de date disponibilă")

    def get_quote(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        return self._fetch_with_cache_and_fallback(
            cache_key=f"quote:{symbol}",
            category="quote",
            fetcher=lambda p: p.get_quote(symbol),
        )

    def get_history(self, ticker: str, timeframe: str = "1A") -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        tf = timeframe.upper() if timeframe.upper() in ("1L", "6L", "1A", "5A", "MAX") else "1A"
        return self._fetch_with_cache_and_fallback(
            cache_key=f"history:{symbol}:{tf}",
            category="history",
            fetcher=lambda p: p.get_history(symbol, tf),
        )

    def get_fundamentals(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        return self._fetch_with_cache_and_fallback(
            cache_key=f"fundamentals:{symbol}",
            category="fundamentals",
            fetcher=lambda p: p.get_fundamentals(symbol),
        )

    def get_dividends(self, ticker: str) -> dict[str, Any]:
        symbol = validate_ticker(ticker)
        return self._fetch_with_cache_and_fallback(
            cache_key=f"dividends:{symbol}",
            category="dividends",
            fetcher=lambda p: p.get_dividends(symbol),
        )

    def search(self, query: str) -> dict[str, Any]:
        cleaned = (query or "").strip()
        if not cleaned:
            return {
                "query": "",
                "results": [],
                "source": "yfinance",
                "lastUpdated": "",
                "fromCache": False,
            }
        cache_key = f"search:{cleaned.lower()}"
        return self._fetch_with_cache_and_fallback(
            cache_key=cache_key,
            category="search",
            fetcher=lambda p: {
                "query": cleaned,
                "results": p.search(cleaned),
            },
        )
