"""Cache hibrid (în memorie L1 + SQLite L2) cu durate TTL diferențiate pe categorii."""
from __future__ import annotations

import json
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.db.database import SQLiteDatabase


@dataclass
class CacheHit:
    payload: dict[str, Any]
    source: str
    stored_at: str


class LayeredCache:
    """
    Cache cu două niveluri:
    - L1: dicționar în memorie protejat cu RLock (acces instant)
    - L2: tabel SQLite persistent între repornirile serverului
    """

    def __init__(self, db: SQLiteDatabase, ttl_by_category: dict[str, int]) -> None:
        self.db = db
        self.ttl_by_category = dict(ttl_by_category)
        self._lock = threading.RLock()
        self._memory: dict[str, tuple[dict[str, Any], str, str, float]] = {}

    def get_ttl(self, category: str) -> int:
        return self.ttl_by_category.get(category, 300)

    def get(self, cache_key: str) -> CacheHit | None:
        now = time.time()
        with self._lock:
            mem_entry = self._memory.get(cache_key)
            if mem_entry is not None:
                payload, source, stored_at, expires_at = mem_entry
                if now < expires_at:
                    return CacheHit(payload=payload, source=source, stored_at=stored_at)
                self._memory.pop(cache_key, None)

        with self.db.connection() as conn:
            row = conn.execute(
                """
                SELECT payload_json, source, stored_at, expires_at
                FROM market_cache
                WHERE cache_key = ?
                """,
                (cache_key,),
            ).fetchone()
            if row is None:
                return None

            expires_at = float(row["expires_at"])
            if now >= expires_at:
                conn.execute("DELETE FROM market_cache WHERE cache_key = ?", (cache_key,))
                return None

            payload = json.loads(row["payload_json"])
            source = str(row["source"])
            stored_at = str(row["stored_at"])

        with self._lock:
            self._memory[cache_key] = (payload, source, stored_at, expires_at)

        return CacheHit(payload=payload, source=source, stored_at=stored_at)

    def set(
        self,
        cache_key: str,
        category: str,
        payload: dict[str, Any],
        source: str,
        ttl_seconds: int | None = None,
    ) -> str:
        ttl = ttl_seconds if ttl_seconds is not None else self.get_ttl(category)
        stored_at = datetime.now(timezone.utc).isoformat()
        expires_at = time.time() + ttl
        payload_json = json.dumps(payload, ensure_ascii=False)

        with self._lock:
            self._memory[cache_key] = (payload, source, stored_at, expires_at)

        with self.db.connection() as conn:
            conn.execute(
                """
                INSERT INTO market_cache (cache_key, category, payload_json, source, stored_at, expires_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(cache_key) DO UPDATE SET
                    category = excluded.category,
                    payload_json = excluded.payload_json,
                    source = excluded.source,
                    stored_at = excluded.stored_at,
                    expires_at = excluded.expires_at
                """,
                (cache_key, category, payload_json, source, stored_at, expires_at),
            )
        return stored_at

    def clear_memory(self) -> None:
        with self._lock:
            self._memory.clear()
