"""Teste de integrare și securitate pentru rutele CRUD /portfolio, /alerts și /ai-keys."""
from __future__ import annotations

import os
from pathlib import Path
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _make_test_settings(tmp_path: Path) -> Settings:
    return Settings(
        host="127.0.0.1",
        port=8000,
        allowed_origins=["http://localhost:3000"],
        sqlite_db_path=tmp_path / "api_test.db",
        vault_key_file_path=tmp_path / ".vault.key",
        encryption_key="test-master-secret-for-pytest",
        fmp_api_key="",
        alpha_vantage_api_key="",
        finnhub_api_key="",
        cache_ttl_quote=180,
        cache_ttl_history=300,
        cache_ttl_fundamentals=86400,
        cache_ttl_dividends=86400,
        cache_ttl_search=3600,
        rate_limit_max_requests=60,
        rate_limit_window_seconds=60,
        auth_token_file_path=tmp_path / ".investmind-local.token",
        local_auth_token="",
    )


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_requests_return_401_and_local_token_is_0600(tmp_path: Path) -> None:
    settings = _make_test_settings(tmp_path)
    app = create_app(settings_override=settings)
    client = TestClient(app)

    token_file = settings.auth_token_file_path
    assert token_file is not None and token_file.exists()
    assert (os.stat(token_file).st_mode & 0o777) == 0o600

    for method, path, payload in [
        ("GET", "/portfolio", None),
        ("POST", "/portfolio", {"ticker": "AAPL", "type": "BUY", "quantity": 1, "price": 100, "date": "2026-12-01"}),
        ("GET", "/alerts", None),
        ("POST", "/alerts", {"ticker": "AAPL", "condition": "ABOVE", "target_price": 250}),
        ("GET", "/ai-keys", None),
        ("PUT", "/ai-keys/openai", {"api_key": "sk-secret-value-123456"}),
        ("DELETE", "/ai-keys/openai", None),
    ]:
        res = client.request(method, path, json=payload)
        assert res.status_code == 401, f"Expected 401 for {method} {path}, got {res.status_code}"

        bad_res = client.request(
            method,
            path,
            json=payload,
            headers=_auth_headers("wrong-token-value"),
        )
        assert bad_res.status_code == 401


def test_user_a_cannot_read_or_modify_user_b_data_or_keys(tmp_path: Path) -> None:
    def fake_firebase_verifier(token: str) -> str | None:
        if token == "token-user-a":
            return "user-a-uid"
        if token == "token-user-b":
            return "user-b-uid"
        return None

    app = create_app(
        settings_override=_make_test_settings(tmp_path),
        firebase_verifier_override=fake_firebase_verifier,
    )
    client = TestClient(app)
    headers_a = _auth_headers("token-user-a")
    headers_b = _auth_headers("token-user-b")

    # User A creează o tranzacție, o alertă și o cheie API
    tx_res = client.post(
        "/portfolio",
        headers=headers_a,
        json={
            "ticker": "AAPL",
            "type": "BUY",
            "quantity": 5,
            "price": 200,
            "date": "2026-12-01",
        },
    )
    assert tx_res.status_code == 201
    tx_id = tx_res.json()["id"]
    assert tx_res.json()["owner_id"] == "user-a-uid"

    alert_res = client.post(
        "/alerts",
        headers=headers_a,
        json={
            "ticker": "AAPL",
            "condition": "ABOVE",
            "target_price": 250,
        },
    )
    assert alert_res.status_code == 201
    alert_id = alert_res.json()["id"]
    assert alert_res.json()["owner_id"] == "user-a-uid"

    secret_a = "sk-user-a-private-openai-key-987654"
    key_res = client.put(
        "/ai-keys/openai",
        headers=headers_a,
        json={"api_key": secret_a},
    )
    assert key_res.status_code == 200
    assert secret_a not in key_res.text

    # User B nu vede nimic din datele lui User A
    assert client.get("/portfolio", headers=headers_b).json() == []
    assert client.get("/alerts", headers=headers_b).json() == []
    keys_b = client.get("/ai-keys", headers=headers_b).json()
    assert next(k for k in keys_b if k["provider"] == "openai")["has_key"] is False

    # User B nu poate modifica sau șterge datele lui User A
    assert (
        client.put(
            f"/portfolio/{tx_id}",
            headers=headers_b,
            json={
                "ticker": "AAPL",
                "type": "BUY",
                "quantity": 99,
                "price": 1,
                "date": "2026-12-01",
            },
        ).status_code
        == 404
    )
    assert client.delete(f"/portfolio/{tx_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/alerts/{alert_id}", headers=headers_b).status_code == 404

    # Clientul nu poate injecta owner_id în payload (respins cu 422 extra='forbid')
    forged = client.post(
        "/portfolio",
        headers=headers_b,
        json={
            "owner_id": "user-a-uid",
            "ticker": "MSFT",
            "type": "BUY",
            "quantity": 1,
            "price": 400,
            "date": "2026-12-01",
        },
    )
    assert forged.status_code == 422


def test_portfolio_crud_lifecycle(tmp_path: Path) -> None:
    app = create_app(settings_override=_make_test_settings(tmp_path))
    client = TestClient(app)
    headers = _auth_headers(app.state.auth_service.local_token)

    res_empty = client.get("/portfolio", headers=headers)
    assert res_empty.status_code == 200
    assert res_empty.json() == []

    res_create = client.post(
        "/portfolio",
        headers=headers,
        json={
            "ticker": "aapl",
            "type": "BUY",
            "quantity": 10,
            "price": 195.5,
            "date": "2026-11-15",
            "commission": 2.5,
            "currency": "USD",
            "notes": "Acumulare inițială",
        },
    )
    assert res_create.status_code == 201
    created = res_create.json()
    assert created["ticker"] == "AAPL"
    assert created["quantity"] == 10
    tx_id = created["id"]

    res_list = client.get("/portfolio", headers=headers)
    assert res_list.status_code == 200
    assert len(res_list.json()) == 1

    res_update = client.put(
        f"/portfolio/{tx_id}",
        headers=headers,
        json={
            "ticker": "AAPL",
            "type": "BUY",
            "quantity": 15,
            "price": 198.0,
            "date": "2026-11-16",
            "commission": 3.0,
            "currency": "USD",
            "notes": "Suplimentare poziție",
        },
    )
    assert res_update.status_code == 200
    assert res_update.json()["quantity"] == 15

    res_invalid = client.post(
        "/portfolio",
        headers=headers,
        json={
            "ticker": "MSFT",
            "type": "BUY",
            "quantity": -5,
            "price": 400,
            "date": "2026-11-16",
        },
    )
    assert res_invalid.status_code == 422

    res_del = client.delete(f"/portfolio/{tx_id}", headers=headers)
    assert res_del.status_code == 204
    assert client.get("/portfolio", headers=headers).json() == []

    res_missing = client.delete("/portfolio/non-existent-id", headers=headers)
    assert res_missing.status_code == 404


def test_ai_keys_endpoints_never_expose_plaintext(tmp_path: Path) -> None:
    app = create_app(settings_override=_make_test_settings(tmp_path))
    client = TestClient(app)
    headers = _auth_headers(app.state.auth_service.local_token)

    secret = "sk-proj-very-secret-openai-token-123456"
    res_put = client.put("/ai-keys/openai", headers=headers, json={"api_key": secret})
    assert res_put.status_code == 200
    body = res_put.json()
    assert body["has_key"] is True
    assert body["masked_preview"] == "sk-p...3456"
    assert secret not in res_put.text

    res_list = client.get("/ai-keys", headers=headers)
    assert res_list.status_code == 200
    assert secret not in res_list.text

    res_bad = client.put("/ai-keys/unknown_vendor", headers=headers, json={"api_key": secret})
    assert res_bad.status_code == 400

    res_del = client.delete("/ai-keys/openai", headers=headers)
    assert res_del.status_code == 204


def test_price_alerts_crud_lifecycle(tmp_path: Path) -> None:
    app = create_app(settings_override=_make_test_settings(tmp_path))
    client = TestClient(app)
    headers = _auth_headers(app.state.auth_service.local_token)

    assert client.get("/alerts", headers=headers).json() == []

    res_create = client.post(
        "/alerts",
        headers=headers,
        json={
            "ticker": "msft",
            "condition": "ABOVE",
            "target_price": 430.0,
            "currency": "USD",
            "active": True,
            "note": "Prag depășit",
        },
    )
    assert res_create.status_code == 201
    created = res_create.json()
    assert created["ticker"] == "MSFT"
    alert_id = created["id"]

    res_update = client.put(
        f"/alerts/{alert_id}",
        headers=headers,
        json={
            "ticker": "MSFT",
            "condition": "BELOW",
            "target_price": 410.0,
            "currency": "USD",
            "active": False,
            "note": "Actualizat",
            "acknowledged_at": "2026-12-01T12:00:00Z",
        },
    )
    assert res_update.status_code == 200
    assert res_update.json()["active"] is False
    assert res_update.json()["condition"] == "BELOW"

    assert client.delete(f"/alerts/{alert_id}", headers=headers).status_code == 204
    assert client.get("/alerts", headers=headers).json() == []
