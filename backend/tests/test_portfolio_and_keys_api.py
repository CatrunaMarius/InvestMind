"""Teste de integrare pentru rutele CRUD /portfolio și stocarea criptată /ai-keys."""
from __future__ import annotations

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
    )


def test_portfolio_crud_lifecycle(tmp_path: Path) -> None:
    app = create_app(settings_override=_make_test_settings(tmp_path))
    client = TestClient(app)

    # Lista inițială este goală
    res_empty = client.get("/portfolio")
    assert res_empty.status_code == 200
    assert res_empty.json() == []

    # Creează o tranzacție validă
    res_create = client.post(
        "/portfolio",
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

    # Citește lista
    res_list = client.get("/portfolio")
    assert res_list.status_code == 200
    assert len(res_list.json()) == 1

    # Actualizează tranzacția
    res_update = client.put(
        f"/portfolio/{tx_id}",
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

    # Validare date invalide -> 422
    res_invalid = client.post(
        "/portfolio",
        json={
            "ticker": "MSFT",
            "type": "BUY",
            "quantity": -5,
            "price": 400,
            "date": "2026-11-16",
        },
    )
    assert res_invalid.status_code == 422

    # Șterge tranzacția
    res_del = client.delete(f"/portfolio/{tx_id}")
    assert res_del.status_code == 204
    assert client.get("/portfolio").json() == []

    # Ștergere ID inexistent -> 404
    res_missing = client.delete("/portfolio/non-existent-id")
    assert res_missing.status_code == 404


def test_ai_keys_endpoints_never_expose_plaintext(tmp_path: Path) -> None:
    app = create_app(settings_override=_make_test_settings(tmp_path))
    client = TestClient(app)

    secret = "sk-proj-very-secret-openai-token-123456"
    res_put = client.put("/ai-keys/openai", json={"api_key": secret})
    assert res_put.status_code == 200
    body = res_put.json()
    assert body["has_key"] is True
    assert body["masked_preview"] == "sk-p...3456"
    assert secret not in res_put.text

    res_list = client.get("/ai-keys")
    assert res_list.status_code == 200
    assert secret not in res_list.text

    res_bad = client.put("/ai-keys/unknown_vendor", json={"api_key": secret})
    assert res_bad.status_code == 400

    res_del = client.delete("/ai-keys/openai")
    assert res_del.status_code == 204


def test_price_alerts_crud_lifecycle(tmp_path: Path) -> None:
    app = create_app(settings_override=_make_test_settings(tmp_path))
    client = TestClient(app)

    assert client.get("/alerts").json() == []

    res_create = client.post(
        "/alerts",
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

    assert client.delete(f"/alerts/{alert_id}").status_code == 204
    assert client.get("/alerts").json() == []

