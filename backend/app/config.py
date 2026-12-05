"""Configurare centralizată pentru backend-ul InvestMind FastAPI."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def _int_env(name: str, default: int, minimum: int = 1) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        parsed = int(raw)
        return max(parsed, minimum)
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    allowed_origins: list[str]
    sqlite_db_path: Path
    vault_key_file_path: Path
    encryption_key: str
    fmp_api_key: str
    alpha_vantage_api_key: str
    finnhub_api_key: str
    cache_ttl_quote: int
    cache_ttl_history: int
    cache_ttl_fundamentals: int
    cache_ttl_dividends: int
    cache_ttl_search: int
    rate_limit_max_requests: int
    rate_limit_window_seconds: int
    auth_token_file_path: Path | None = None
    local_auth_token: str = ""


def get_settings() -> Settings:
    raw_origins = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    )
    origins = [
        o.strip()
        for o in raw_origins.split(",")
        if o.strip() and o.strip() != "*"
    ]

    app_url = os.getenv("APP_URL", "").strip()
    if app_url and app_url != "MY_APP_URL" and app_url != "*" and app_url not in origins:
        origins.append(app_url)

    db_raw = os.getenv("SQLITE_DB_PATH", "data/investmind.db").strip() or "data/investmind.db"
    db_path = Path(db_raw)
    if not db_path.is_absolute():
        db_path = (BACKEND_DIR / db_path).resolve()

    vault_key_path = db_path.parent / ".vault.key"

    auth_file_raw = os.getenv("INVESTMIND_AUTH_TOKEN_FILE", "").strip()
    if auth_file_raw:
        auth_token_file_path = Path(auth_file_raw)
        if not auth_token_file_path.is_absolute():
            auth_token_file_path = (BACKEND_DIR / auth_token_file_path).resolve()
    else:
        auth_token_file_path = db_path.parent / ".investmind-local.token"

    # Prețuri: 60-300s (implicit 180s = 3 minute), Fundamentale & Dividende: 24h (86400s)
    quote_ttl = min(max(_int_env("CACHE_TTL_QUOTE_SECONDS", 180, 60), 60), 300)

    return Settings(
        host=os.getenv("HOST", "0.0.0.0").strip() or "0.0.0.0",
        port=_int_env("PORT", 8000, 1),
        allowed_origins=origins,
        sqlite_db_path=db_path,
        vault_key_file_path=vault_key_path,
        encryption_key=os.getenv("INVESTMIND_ENCRYPTION_KEY", "").strip(),
        fmp_api_key=os.getenv("FMP_API_KEY", "").strip(),
        alpha_vantage_api_key=os.getenv("ALPHA_VANTAGE_API_KEY", "").strip(),
        finnhub_api_key=os.getenv("FINNHUB_API_KEY", "").strip(),
        cache_ttl_quote=quote_ttl,
        cache_ttl_history=_int_env("CACHE_TTL_HISTORY_SECONDS", 300, 60),
        cache_ttl_fundamentals=_int_env("CACHE_TTL_FUNDAMENTALS_SECONDS", 86400, 60),
        cache_ttl_dividends=_int_env("CACHE_TTL_DIVIDENDS_SECONDS", 86400, 60),
        cache_ttl_search=_int_env("CACHE_TTL_SEARCH_SECONDS", 3600, 60),
        rate_limit_max_requests=_int_env("RATE_LIMIT_MAX_REQUESTS", 60, 1),
        rate_limit_window_seconds=_int_env("RATE_LIMIT_WINDOW_SECONDS", 60, 1),
        auth_token_file_path=auth_token_file_path,
        local_auth_token=os.getenv("INVESTMIND_LOCAL_AUTH_TOKEN", "").strip(),
    )
