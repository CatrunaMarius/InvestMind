"""Gestionare conexiune și schemă SQLite (tranzacții portofoliu, cache L2, chei AI criptate izolate pe owner_id)."""
from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator


class SQLiteDatabase:
    """Wrapper thread-safe pentru SQLite cu interogări exclusiv parametrizate."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self.init_schema()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
            conn.row_factory = sqlite3.Row
            try:
                conn.execute("PRAGMA journal_mode=WAL;")
                conn.execute("PRAGMA foreign_keys=ON;")
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def init_schema(self) -> None:
        with self.connection() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS market_cache (
                    cache_key TEXT PRIMARY KEY,
                    category TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    source TEXT NOT NULL,
                    stored_at TEXT NOT NULL,
                    expires_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_market_cache_expires
                    ON market_cache(expires_at);

                CREATE TABLE IF NOT EXISTS portfolio_transactions (
                    id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL DEFAULT 'default',
                    ticker TEXT NOT NULL,
                    type TEXT NOT NULL CHECK(type IN ('BUY', 'SELL')),
                    quantity REAL NOT NULL CHECK(quantity > 0),
                    price REAL NOT NULL CHECK(price > 0),
                    date TEXT NOT NULL,
                    commission REAL NOT NULL DEFAULT 0 CHECK(commission >= 0),
                    currency TEXT NOT NULL CHECK(currency IN ('USD', 'EUR', 'RON')),
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_portfolio_owner_date
                    ON portfolio_transactions(owner_id, date DESC);

                CREATE TABLE IF NOT EXISTS encrypted_api_keys (
                    owner_id TEXT NOT NULL DEFAULT 'default',
                    provider TEXT NOT NULL,
                    ciphertext BLOB NOT NULL,
                    masked_preview TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (owner_id, provider)
                );

                CREATE TABLE IF NOT EXISTS price_alerts (
                    id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL DEFAULT 'default',
                    ticker TEXT NOT NULL,
                    condition TEXT NOT NULL CHECK(condition IN ('BELOW', 'ABOVE', 'DAILY_CHANGE', 'DIVIDEND_ANNOUNCED', 'EARNINGS_UPCOMING', 'ALLOCATION_DRIFT')),
                    target_price REAL NOT NULL CHECK(target_price > 0),
                    currency TEXT NOT NULL CHECK(currency IN ('USD', 'EUR', 'RON')),
                    active INTEGER NOT NULL DEFAULT 1,
                    note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    acknowledged_at TEXT
                );
                CREATE INDEX IF NOT EXISTS idx_price_alerts_owner
                    ON price_alerts(owner_id, created_at DESC);
                """
            )

            # Migrare sigură dacă există o tabelă veche encrypted_api_keys fără coloana owner_id
            cols = [
                row["name"]
                for row in conn.execute("PRAGMA table_info(encrypted_api_keys)").fetchall()
            ]
            if cols and "owner_id" not in cols:
                conn.executescript(
                    """
                    CREATE TABLE encrypted_api_keys_v2 (
                        owner_id TEXT NOT NULL DEFAULT 'default',
                        provider TEXT NOT NULL,
                        ciphertext BLOB NOT NULL,
                        masked_preview TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        PRIMARY KEY (owner_id, provider)
                    );
                    INSERT INTO encrypted_api_keys_v2 (owner_id, provider, ciphertext, masked_preview, updated_at)
                    SELECT 'default', provider, ciphertext, masked_preview, updated_at FROM encrypted_api_keys;
                    DROP TABLE encrypted_api_keys;
                    ALTER TABLE encrypted_api_keys_v2 RENAME TO encrypted_api_keys;
                    """
                )
