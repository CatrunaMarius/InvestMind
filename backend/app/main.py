"""Punct de intrare FastAPI pentru InvestMind Backend."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.cache.layered_cache import LayeredCache
from app.config import Settings, get_settings
from app.db.database import SQLiteDatabase
from app.providers.base import ProviderError, SlidingWindowRateLimiter
from app.providers.fallback_providers import (
    AlphaVantageProvider,
    FinnhubProvider,
    FMPProvider,
)
from app.providers.router import MarketDataService
from app.providers.yfinance_provider import YFinanceProvider
from app.routers import ai_keys, alerts, market, portfolio
from app.security.auth import FastApiAuthService, FirebaseVerifier
from app.security.crypto_vault import CryptoApiKeyVault

MAX_REQUEST_BODY_BYTES = 512 * 1024


def create_app(
    settings_override: Settings | None = None,
    market_service_override: MarketDataService | None = None,
    firebase_verifier_override: FirebaseVerifier | None = None,
) -> FastAPI:
    settings = settings_override or get_settings()

    db = SQLiteDatabase(settings.sqlite_db_path)
    vault = CryptoApiKeyVault(
        db=db,
        configured_secret=settings.encryption_key,
        key_file_path=settings.vault_key_file_path,
    )
    auth_token_path = (
        settings.auth_token_file_path
        if settings.auth_token_file_path is not None
        else settings.sqlite_db_path.parent / ".investmind-local.token"
    )
    auth_service = FastApiAuthService(
        token_file_path=auth_token_path,
        configured_local_token=settings.local_auth_token,
        firebase_verifier=firebase_verifier_override,
    )

    cache = LayeredCache(
        db=db,
        ttl_by_category={
            "quote": settings.cache_ttl_quote,
            "history": settings.cache_ttl_history,
            "fundamentals": settings.cache_ttl_fundamentals,
            "dividends": settings.cache_ttl_dividends,
            "search": settings.cache_ttl_search,
        },
    )

    rate_limiter = SlidingWindowRateLimiter(
        max_requests=settings.rate_limit_max_requests,
        window_seconds=settings.rate_limit_window_seconds,
    )

    if market_service_override is not None:
        market_service = market_service_override
    else:
        providers = [
            YFinanceProvider(),
            FMPProvider(lambda: vault.get_decrypted_key("fmp") or settings.fmp_api_key),
            AlphaVantageProvider(
                lambda: vault.get_decrypted_key("alphavantage") or settings.alpha_vantage_api_key
            ),
            FinnhubProvider(lambda: vault.get_decrypted_key("finnhub") or settings.finnhub_api_key),
        ]
        market_service = MarketDataService(
            providers=providers,
            cache=cache,
            rate_limiter=rate_limiter,
        )

    app = FastAPI(
        title="InvestMind Python API",
        description="Backend FastAPI pentru date bursiere (yfinance + fallback), cache hibrid, portofoliu CRUD și stocare criptată a cheilor AI.",
        version="1.1.0",
    )

    safe_origins = [o for o in settings.allowed_origins if o.strip() and o.strip() != "*"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=safe_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    @app.middleware("http")
    async def limit_body_size_middleware(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BODY_BYTES:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "Payload-ul depășește limita maximă de 512 KB."},
                    )
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content={"detail": "Header Content-Length invalid."},
                )
        return await call_next(request)

    app.state.settings = settings
    app.state.db = db
    app.state.vault = vault
    app.state.auth_service = auth_service
    app.state.cache = cache
    app.state.market_service = market_service

    @app.exception_handler(ProviderError)
    async def provider_error_handler(_request: Request, exc: ProviderError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code},
        )

    @app.get("/health", tags=["Sistem"])
    def healthcheck() -> dict[str, object]:
        return {
            "status": "ok",
            "primaryProvider": "yfinance",
            "authRequired": True,
            "cacheTtlSeconds": {
                "quote": settings.cache_ttl_quote,
                "history": settings.cache_ttl_history,
                "fundamentals": settings.cache_ttl_fundamentals,
                "dividends": settings.cache_ttl_dividends,
            },
        }

    app.include_router(market.router)
    app.include_router(portfolio.router)
    app.include_router(alerts.router)
    app.include_router(ai_keys.router)

    return app


app = create_app()
