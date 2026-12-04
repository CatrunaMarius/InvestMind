"""Teste unitare pentru cache-ul L1+L2 (memorie + SQLite) și seiful criptografic Fernet."""
from __future__ import annotations

import sqlite3
import time
from pathlib import Path

from app.cache.layered_cache import LayeredCache
from app.db.database import SQLiteDatabase
from app.security.crypto_vault import CryptoApiKeyVault


def test_layered_cache_persists_to_sqlite_and_respects_different_ttls(tmp_path: Path) -> None:
    db = SQLiteDatabase(tmp_path / "cache_test.db")
    cache = LayeredCache(
        db=db,
        ttl_by_category={
            "quote": 180,
            "fundamentals": 86400,
            "dividends": 86400,
        },
    )

    assert cache.get_ttl("quote") == 180
    assert cache.get_ttl("fundamentals") == 86400
    assert cache.get_ttl("dividends") == 86400

    cache.set("quote:AAPL", "quote", {"ticker": "AAPL", "currentPrice": 225.5}, "yfinance")
    hit_l1 = cache.get("quote:AAPL")
    assert hit_l1 is not None
    assert hit_l1.payload["currentPrice"] == 225.5

    # Golește cache-ul L1 din memorie și verifică recuperarea din L2 SQLite
    cache.clear_memory()
    hit_l2 = cache.get("quote:AAPL")
    assert hit_l2 is not None
    assert hit_l2.payload["currentPrice"] == 225.5
    assert hit_l2.source == "yfinance"

    # Verifică expirarea unui element cu TTL scurt
    cache.set("quote:EXPIRED", "quote", {"ticker": "MSFT"}, "yfinance", ttl_seconds=1)
    time.sleep(1.1)
    assert cache.get("quote:EXPIRED") is None


def test_crypto_vault_encrypts_api_keys_in_sqlite(tmp_path: Path) -> None:
    db_path = tmp_path / "vault_test.db"
    db = SQLiteDatabase(db_path)
    vault = CryptoApiKeyVault(db=db, configured_secret="parola-test-investmind-32chars")

    secret_key = "sk-ant-api03-super-secret-value-987654"
    status_info = vault.save_key("anthropic", secret_key)

    assert status_info["has_key"] is True
    assert status_info["masked_preview"] == "sk-a...7654"
    assert secret_key not in str(status_info)

    # Verifică că în SQLite nu există cheia în clar
    raw_conn = sqlite3.connect(str(db_path))
    row = raw_conn.execute(
        "SELECT ciphertext, masked_preview FROM encrypted_api_keys WHERE provider = ?",
        ("anthropic",),
    ).fetchone()
    raw_conn.close()

    assert row is not None
    ciphertext_bytes = bytes(row[0])
    assert secret_key.encode("utf-8") not in ciphertext_bytes
    assert row[1] == "sk-a...7654"

    # Decriptare internă corectă
    assert vault.get_decrypted_key("anthropic") == secret_key
    assert vault.delete_key("anthropic") is True
    assert vault.get_decrypted_key("anthropic") is None
