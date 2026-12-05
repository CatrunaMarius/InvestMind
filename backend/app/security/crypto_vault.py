"""Seif criptografic pentru stocarea securizată a cheilor API AI în SQLite (Fernet AES + HMAC), izolat pe owner_id."""
from __future__ import annotations

import base64
import hashlib
import os
from datetime import datetime, timezone
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.db.database import SQLiteDatabase

SUPPORTED_API_KEY_PROVIDERS = (
    "gemini",
    "anthropic",
    "openai",
    "grok",
    "fmp",
    "alphavantage",
    "finnhub",
)


def _derive_fernet_key(raw_secret: str) -> bytes:
    """Acceptă o cheie Fernet validă sau derivă determinist 32 bytes prin SHA-256."""
    stripped = raw_secret.strip().encode("utf-8")
    try:
        decoded = base64.urlsafe_b64decode(stripped)
        if len(decoded) == 32:
            Fernet(stripped)
            return stripped
    except Exception:
        pass
    digest = hashlib.sha256(stripped).digest()
    return base64.urlsafe_b64encode(digest)


def _mask_key(plaintext: str) -> str:
    trimmed = plaintext.strip()
    if len(trimmed) <= 8:
        return "****"
    return f"{trimmed[:4]}...{trimmed[-4:]}"


class CryptoApiKeyVault:
    """Stochează și citește cheile API exclusiv criptat în SQLite, izolat pe owner_id."""

    def __init__(
        self,
        db: SQLiteDatabase,
        configured_secret: str = "",
        key_file_path: Path | None = None,
    ) -> None:
        self.db = db
        self._fernet = Fernet(self._resolve_master_key(configured_secret, key_file_path))

    @staticmethod
    def _resolve_master_key(configured_secret: str, key_file_path: Path | None) -> bytes:
        if configured_secret.strip():
            return _derive_fernet_key(configured_secret)

        if key_file_path is not None:
            key_file_path.parent.mkdir(parents=True, exist_ok=True)
            if key_file_path.exists():
                existing = key_file_path.read_text(encoding="utf-8").strip()
                if existing:
                    return _derive_fernet_key(existing)
            generated = Fernet.generate_key().decode("ascii")
            key_file_path.write_text(generated, encoding="utf-8")
            try:
                os.chmod(key_file_path, 0o600)
            except OSError:
                pass
            return generated.encode("ascii")

        return Fernet.generate_key()

    def save_key(
        self,
        provider: str,
        plaintext_key: str,
        owner_id: str = "default",
    ) -> dict[str, str | bool]:
        owner = owner_id.strip() or "default"
        provider_id = provider.strip().lower()
        cleaned = plaintext_key.strip()
        if not cleaned:
            raise ValueError("Cheia API nu poate fi goală.")
        token = self._fernet.encrypt(cleaned.encode("utf-8"))
        masked = _mask_key(cleaned)
        now_iso = datetime.now(timezone.utc).isoformat()
        with self.db.connection() as conn:
            conn.execute(
                """
                INSERT INTO encrypted_api_keys (owner_id, provider, ciphertext, masked_preview, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(owner_id, provider) DO UPDATE SET
                    ciphertext = excluded.ciphertext,
                    masked_preview = excluded.masked_preview,
                    updated_at = excluded.updated_at
                """,
                (owner, provider_id, token, masked, now_iso),
            )
        return {
            "provider": provider_id,
            "has_key": True,
            "masked_preview": masked,
            "updated_at": now_iso,
        }

    def get_decrypted_key(
        self,
        provider: str,
        owner_id: str = "default",
    ) -> str | None:
        """Folosit strict intern pe server pentru apeluri către furnizorii de rezervă."""
        owner = owner_id.strip() or "default"
        provider_id = provider.strip().lower()
        with self.db.connection() as conn:
            row = conn.execute(
                "SELECT ciphertext FROM encrypted_api_keys WHERE owner_id = ? AND provider = ?",
                (owner, provider_id),
            ).fetchone()
        if not row:
            return None
        try:
            decrypted = self._fernet.decrypt(bytes(row["ciphertext"]))
            return decrypted.decode("utf-8")
        except (InvalidToken, ValueError):
            return None

    def delete_key(self, provider: str, owner_id: str = "default") -> bool:
        owner = owner_id.strip() or "default"
        provider_id = provider.strip().lower()
        with self.db.connection() as conn:
            cur = conn.execute(
                "DELETE FROM encrypted_api_keys WHERE owner_id = ? AND provider = ?",
                (owner, provider_id),
            )
            return cur.rowcount > 0

    def list_statuses(self, owner_id: str = "default") -> list[dict[str, str | bool | None]]:
        owner = owner_id.strip() or "default"
        with self.db.connection() as conn:
            rows = conn.execute(
                "SELECT provider, masked_preview, updated_at FROM encrypted_api_keys WHERE owner_id = ?",
                (owner,),
            ).fetchall()
        by_provider = {row["provider"]: row for row in rows}
        statuses: list[dict[str, str | bool | None]] = []
        for provider_id in SUPPORTED_API_KEY_PROVIDERS:
            row = by_provider.get(provider_id)
            statuses.append(
                {
                    "provider": provider_id,
                    "has_key": row is not None,
                    "masked_preview": row["masked_preview"] if row else None,
                    "updated_at": row["updated_at"] if row else None,
                }
            )
        return statuses
