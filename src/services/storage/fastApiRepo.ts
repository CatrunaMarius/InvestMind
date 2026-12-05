/**
 * Client HTTP pentru endpoint-urile Python FastAPI:
 * - /portfolio (CRUD tranzacții în SQLite izolate pe token Bearer)
 * - /alerts (CRUD alerte de preț izolate pe token Bearer)
 * - /ai-keys (stocare criptată Fernet AES a cheilor API pe server)
 *
 * Securitate: clientul NU trimite owner_id; identitatea este derivată exclusiv din tokenul Bearer.
 */
import type { PriceAlert, PriceAlertCondition, Transaction } from '../../types/finance';
import { authorizedFetch } from '../security/authClient';

export interface BackendApiKeyStatus {
  provider: string;
  has_key: boolean;
  masked_preview: string | null;
  updated_at: string | null;
}

function normalizeBase(baseUrl: string): string {
  return (baseUrl || '/api/py').replace(/\/+$/, '');
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { detail?: string; error?: string };
  return body.detail || body.error || fallback;
}

export async function fetchBackendPortfolio(baseUrl: string): Promise<Transaction[]> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/portfolio`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la citirea portofoliului.`));
  }
  const rows = (await res.json()) as Array<{
    id: string;
    ticker: string;
    type: 'BUY' | 'SELL';
    quantity: number;
    price: number;
    date: string;
    commission: number;
    currency: 'USD' | 'EUR' | 'RON';
    notes?: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    ticker: r.ticker,
    type: r.type,
    quantity: r.quantity,
    price: r.price,
    date: r.date,
    commission: r.commission,
    currency: r.currency,
    notes: r.notes || undefined,
  }));
}

export async function createBackendTransaction(
  baseUrl: string,
  tx: Transaction,
): Promise<Transaction> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/portfolio`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: tx.id,
      ticker: tx.ticker,
      type: tx.type,
      quantity: tx.quantity,
      price: tx.price,
      date: tx.date,
      commission: tx.commission,
      currency: tx.currency,
      notes: tx.notes ?? '',
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la salvarea tranzacției.`));
  }
  const r = (await res.json()) as Transaction & { notes?: string };
  return { ...r, notes: r.notes || undefined };
}

export async function updateBackendTransaction(
  baseUrl: string,
  tx: Transaction,
): Promise<Transaction> {
  const res = await authorizedFetch(
    `${normalizeBase(baseUrl)}/portfolio/${encodeURIComponent(tx.id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticker: tx.ticker,
        type: tx.type,
        quantity: tx.quantity,
        price: tx.price,
        date: tx.date,
        commission: tx.commission,
        currency: tx.currency,
        notes: tx.notes ?? '',
      }),
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la actualizarea tranzacției.`));
  }
  const r = (await res.json()) as Transaction & { notes?: string };
  return { ...r, notes: r.notes || undefined };
}

export async function deleteBackendTransaction(
  baseUrl: string,
  txId: string,
): Promise<void> {
  const res = await authorizedFetch(
    `${normalizeBase(baseUrl)}/portfolio/${encodeURIComponent(txId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la ștergerea tranzacției.`));
  }
}

export async function fetchEncryptedApiKeyStatuses(
  baseUrl = '/api/py',
): Promise<BackendApiKeyStatus[]> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/ai-keys`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la citirea stării cheilor.`));
  }
  return (await res.json()) as BackendApiKeyStatus[];
}

export async function saveEncryptedApiKey(
  provider: string,
  apiKey: string,
  baseUrl = '/api/py',
): Promise<BackendApiKeyStatus> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/ai-keys/${encodeURIComponent(provider)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la criptarea cheii.`));
  }
  return (await res.json()) as BackendApiKeyStatus;
}

export async function deleteEncryptedApiKey(
  provider: string,
  baseUrl = '/api/py',
): Promise<void> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/ai-keys/${encodeURIComponent(provider)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 204) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la ștergerea cheii.`));
  }
}

interface BackendAlertRow {
  id: string;
  ticker: string;
  condition: PriceAlertCondition;
  target_price: number;
  currency: 'USD' | 'EUR' | 'RON';
  active: boolean;
  note?: string;
  created_at: string;
  acknowledged_at?: string | null;
}

function mapBackendAlert(r: BackendAlertRow): PriceAlert {
  return {
    id: r.id,
    ticker: r.ticker,
    condition: r.condition,
    targetPrice: r.target_price,
    currency: r.currency,
    active: r.active,
    note: r.note || undefined,
    createdAt: r.created_at,
    acknowledgedAt: r.acknowledged_at ?? null,
  };
}

export async function fetchBackendAlerts(baseUrl: string): Promise<PriceAlert[]> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/alerts`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la citirea alertelor.`));
  }
  const rows = (await res.json()) as BackendAlertRow[];
  return rows.map(mapBackendAlert);
}

export async function createBackendAlert(
  baseUrl: string,
  alert: PriceAlert,
): Promise<PriceAlert> {
  const res = await authorizedFetch(`${normalizeBase(baseUrl)}/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: alert.id,
      ticker: alert.ticker,
      condition: alert.condition,
      target_price: alert.targetPrice,
      currency: alert.currency,
      active: alert.active,
      note: alert.note ?? '',
      created_at: alert.createdAt,
      acknowledged_at: alert.acknowledgedAt ?? null,
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la salvarea alertei.`));
  }
  return mapBackendAlert((await res.json()) as BackendAlertRow);
}

export async function updateBackendAlert(
  baseUrl: string,
  alert: PriceAlert,
): Promise<PriceAlert> {
  const res = await authorizedFetch(
    `${normalizeBase(baseUrl)}/alerts/${encodeURIComponent(alert.id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticker: alert.ticker,
        condition: alert.condition,
        target_price: alert.targetPrice,
        currency: alert.currency,
        active: alert.active,
        note: alert.note ?? '',
        acknowledged_at: alert.acknowledgedAt ?? null,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la actualizarea alertei.`));
  }
  return mapBackendAlert((await res.json()) as BackendAlertRow);
}

export async function deleteBackendAlert(
  baseUrl: string,
  alertId: string,
): Promise<void> {
  const res = await authorizedFetch(
    `${normalizeBase(baseUrl)}/alerts/${encodeURIComponent(alertId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(await parseErrorMessage(res, `Eroare HTTP ${res.status} la ștergerea alertei.`));
  }
}
