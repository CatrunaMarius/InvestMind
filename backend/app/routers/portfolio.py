"""Rute CRUD pentru tranzacțiile de portofoliu stocate în SQLite, izolate pe utilizatorul autentificat."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.db.database import SQLiteDatabase
from app.models.schemas import (
    TransactionCreate,
    TransactionRecord,
    TransactionUpdate,
)
from app.security.auth import AuthenticatedUser, require_authenticated_user

router = APIRouter(prefix="/portfolio", tags=["Portofoliu"])


def get_db(request: Request) -> SQLiteDatabase:
    return request.app.state.db


def _row_to_record(row) -> TransactionRecord:
    return TransactionRecord(
        id=row["id"],
        owner_id=row["owner_id"],
        ticker=row["ticker"],
        type=row["type"],
        quantity=float(row["quantity"]),
        price=float(row["price"]),
        date=row["date"],
        commission=float(row["commission"]),
        currency=row["currency"],
        notes=row["notes"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


@router.get("", response_model=list[TransactionRecord])
def list_transactions(
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> list[TransactionRecord]:
    with db.connection() as conn:
        rows = conn.execute(
            """
            SELECT id, owner_id, ticker, type, quantity, price, date, commission, currency, notes, created_at, updated_at
            FROM portfolio_transactions
            WHERE owner_id = ?
            ORDER BY date DESC, created_at DESC
            """,
            (user.owner_id,),
        ).fetchall()
    return [_row_to_record(r) for r in rows]


@router.post("", response_model=TransactionRecord, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> TransactionRecord:
    tx_id = (payload.id or f"tx-{uuid.uuid4().hex[:12]}").strip()
    now_iso = datetime.now(timezone.utc).isoformat()
    with db.connection() as conn:
        existing = conn.execute(
            "SELECT id FROM portfolio_transactions WHERE id = ?",
            (tx_id,),
        ).fetchone()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Există deja o tranzacție cu ID-ul {tx_id}.",
            )
        conn.execute(
            """
            INSERT INTO portfolio_transactions
                (id, owner_id, ticker, type, quantity, price, date, commission, currency, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tx_id,
                user.owner_id,
                payload.ticker,
                payload.type,
                payload.quantity,
                payload.price,
                payload.date,
                payload.commission,
                payload.currency,
                payload.notes,
                now_iso,
                now_iso,
            ),
        )
        row = conn.execute(
            "SELECT * FROM portfolio_transactions WHERE id = ? AND owner_id = ?",
            (tx_id, user.owner_id),
        ).fetchone()
    return _row_to_record(row)


@router.put("/{tx_id}", response_model=TransactionRecord)
def update_transaction(
    tx_id: str,
    payload: TransactionUpdate,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> TransactionRecord:
    now_iso = datetime.now(timezone.utc).isoformat()
    with db.connection() as conn:
        cur = conn.execute(
            """
            UPDATE portfolio_transactions
            SET ticker = ?,
                type = ?,
                quantity = ?,
                price = ?,
                date = ?,
                commission = ?,
                currency = ?,
                notes = ?,
                updated_at = ?
            WHERE id = ? AND owner_id = ?
            """,
            (
                payload.ticker,
                payload.type,
                payload.quantity,
                payload.price,
                payload.date,
                payload.commission,
                payload.currency,
                payload.notes,
                now_iso,
                tx_id,
                user.owner_id,
            ),
        )
        if cur.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tranzacția {tx_id} nu a fost găsită.",
            )
        row = conn.execute(
            "SELECT * FROM portfolio_transactions WHERE id = ? AND owner_id = ?",
            (tx_id, user.owner_id),
        ).fetchone()
    return _row_to_record(row)


@router.delete("/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    tx_id: str,
    user: AuthenticatedUser = Depends(require_authenticated_user),
    db: SQLiteDatabase = Depends(get_db),
) -> None:
    with db.connection() as conn:
        cur = conn.execute(
            "DELETE FROM portfolio_transactions WHERE id = ? AND owner_id = ?",
            (tx_id, user.owner_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tranzacția {tx_id} nu a fost găsită.",
            )
