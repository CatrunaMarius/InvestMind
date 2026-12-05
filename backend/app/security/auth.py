"""Autentificare server-side pentru InvestMind FastAPI (token local 0o600, token delegat HMAC și Firebase opțional)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Literal

from fastapi import HTTPException, Request, status

SAFE_OWNER_ID_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{1,128}$")


@dataclass(frozen=True)
class AuthenticatedUser:
    owner_id: str
    mode: Literal["local", "firebase"]


FirebaseVerifier = Callable[[str], str | None]


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(f"{data}{padding}".encode("ascii"))


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


class FastApiAuthService:
    """Verifică cererile Bearer și extrage owner_id exclusiv din tokenul verificat."""

    def __init__(
        self,
        token_file_path: Path,
        configured_local_token: str = "",
        firebase_verifier: FirebaseVerifier | None = None,
    ) -> None:
        self.token_file_path = token_file_path
        self.local_token = self._resolve_or_create_token(configured_local_token)
        self.firebase_verifier = firebase_verifier

    def _resolve_or_create_token(self, configured_local_token: str) -> str:
        from_env = configured_local_token.strip()
        if len(from_env) >= 24:
            return from_env

        self.token_file_path.parent.mkdir(parents=True, exist_ok=True)
        if self.token_file_path.exists():
            existing = self.token_file_path.read_text(encoding="utf-8").strip()
            if len(existing) >= 24:
                try:
                    os.chmod(self.token_file_path, 0o600)
                except OSError:
                    pass
                return existing

        generated = secrets.token_hex(32)
        tmp_path = self.token_file_path.with_suffix(".tmp")
        tmp_path.write_text(f"{generated}\n", encoding="utf-8")
        try:
            os.chmod(tmp_path, 0o600)
        except OSError:
            pass
        os.replace(tmp_path, self.token_file_path)
        try:
            os.chmod(self.token_file_path, 0o600)
        except OSError:
            pass
        return generated

    def _verify_delegation_token(self, token: str) -> AuthenticatedUser | None:
        parts = token.split(".")
        if len(parts) != 3 or parts[0] != "im1":
            return None
        payload_b64, sig_b64 = parts[1], parts[2]
        if not payload_b64 or not sig_b64:
            return None

        expected_sig = _b64url_encode(
            hmac.new(
                self.local_token.encode("utf-8"),
                payload_b64.encode("ascii"),
                hashlib.sha256,
            ).digest()
        )
        if not hmac.compare_digest(sig_b64, expected_sig):
            return None

        try:
            payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        except Exception:
            return None

        if not isinstance(payload, dict):
            return None
        sub = payload.get("sub")
        exp = payload.get("exp")
        mode = payload.get("mode", "local")

        if not isinstance(sub, str) or not SAFE_OWNER_ID_PATTERN.match(sub):
            return None
        if not isinstance(exp, (int, float)) or exp < time.time():
            return None
        normalized_mode: Literal["local", "firebase"] = (
            "firebase" if mode == "firebase" else "local"
        )
        return AuthenticatedUser(owner_id=sub, mode=normalized_mode)

    def verify_bearer_header(self, auth_header: str | None) -> AuthenticatedUser | None:
        if not auth_header:
            return None
        parts = auth_header.strip().split(" ", 1)
        if len(parts) != 2 or parts[0].lower() != "bearer":
            return None
        token = parts[1].strip()
        if not token or len(token) > 8192:
            return None

        if hmac.compare_digest(token, self.local_token):
            return AuthenticatedUser(owner_id="default", mode="local")

        if token.startswith("im1."):
            return self._verify_delegation_token(token)

        if self.firebase_verifier is not None:
            try:
                uid = self.firebase_verifier(token)
                if uid and SAFE_OWNER_ID_PATTERN.match(uid):
                    return AuthenticatedUser(owner_id=uid, mode="firebase")
            except Exception:
                return None

        return None


def require_authenticated_user(request: Request) -> AuthenticatedUser:
    auth_service: FastApiAuthService = request.app.state.auth_service
    user = auth_service.verify_bearer_header(request.headers.get("Authorization"))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autentificare necesară. Furnizează un token Bearer valid.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
