"""Rute CRUD pentru alertele de preț stocate în SQLite, izolate pe utilizatorul autentificat."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.db.database import SQLiteDatabase
from app.models.schemas import (
    PriceAlertCreate,
    PriceAlertRecord,
    PriceAlertUpdate,
)
from app.security.auth import AuthenticatedUser, require_authenticated_user

router = APIRouter(prefix="/alerts", tags=["Alerte prețuri"])


def get_db(request: Request) -> SQLiteDatabase:
    return request.app.state.db


def _row_to_record(row) -> PriceAlertRecord:
    return PriceAlertRecord(
        id=row["id"],
        owner_id=row["owner_id"],
        ticker=row["ticker"],
        condition=row["condition"],
        target_price=float(row["target_price"]),
        currency=row["currency"],
        active=bool(row["active"]),
        note=row["note"],
        created_at=row["created_at"],
        acknowledged_at=row["acknowledged_at"],
    )


@router.get("", response_model=list[PriceAlertRecord])
def list_alerts(
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> list[PriceAlertRecord]:
    with db.connection() as conn:
        rows = conn.execute(
            """
            SELECT id, owner_id, ticker, condition, target_price, currency, active, note, created_at, acknowledged_at
            FROM price_alerts
            WHERE owner_id = ?
            ORDER BY created_at DESC
            """,
            (user.owner_id,),
        ).fetchall()
    return [_row_to_record(r) for r in rows]


@router.post("", response_model=PriceAlertRecord, status_code=status.HTTP_201_CREATED)
def create_alert(
    payload: PriceAlertCreate,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> PriceAlertRecord:
    alert_id = (payload.id or f"alert-{uuid.uuid4().hex[:12]}").strip()
    created_iso = payload.created_at or datetime.now(timezone.utc).isoformat()
    with db.connection() as conn:
        existing = conn.execute(
            "SELECT id FROM price_alerts WHERE id = ?",
            (alert_id,),
        ).fetchone()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Există deja o alertă cu ID-ul {alert_id}.",
            )
        conn.execute(
            """
            INSERT INTO price_alerts
                (id, owner_id, ticker, condition, target_price, currency, active, note, created_at, acknowledged_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                alert_id,
                user.owner_id,
                payload.ticker,
                payload.condition,
                payload.target_price,
                payload.currency,
                1 if payload.active else 0,
                payload.note,
                created_iso,
                payload.acknowledged_at,
            ),
        )
        row = conn.execute(
            "SELECT * FROM price_alerts WHERE id = ? AND owner_id = ?",
            (alert_id, user.owner_id),
        ).fetchone()
    return _row_to_record(row)


@router.put("/{alert_id}", response_model=PriceAlertRecord)
def update_alert(
    alert_id: str,
    payload: PriceAlertUpdate,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> PriceAlertRecord:
    with db.connection() as conn:
        cur = conn.execute(
            """
            UPDATE price_alerts
            SET ticker = ?,
                condition = ?,
                target_price = ?,
                currency = ?,
                active = ?,
                note = ?,
                acknowledged_at = ?
            WHERE id = ? AND owner_id = ?
            """,
            (
                payload.ticker,
                payload.condition,
                payload.target_price,
                payload.currency,
                1 if payload.active else 0,
                payload.note,
                payload.acknowledged_at,
                alert_id,
                user.owner_id,
            ),
        )
        if cur.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Alerta {alert_id} nu a fost găsită.",
            )
        row = conn.execute(
            "SELECT * FROM price_alerts WHERE id = ? AND owner_id = ?",
            (alert_id, user.owner_id),
        ).fetchone()
    return _row_to_record(row)


@router.delete("/{alert_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_alert(
    alert_id: str,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> None:
    with db.connection() as conn:
        cur = conn.execute(
            "DELETE FROM price_alerts WHERE id = ? AND owner_id = ?",
            (alert_id, user.owner_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Alerta {alert_id} nu a fost găsită.",
            )
