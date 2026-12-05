/**
 * Client HTTP pentru seiful criptat server-side (/api/security/keys).
 * Nu primește și nu stochează niciodată chei API în clar în browser.
 */
import type { VaultKeyStatus, VaultProviderId } from '../../server/secretVault';
import { authorizedFetch } from './authClient';

export type { VaultKeyStatus, VaultProviderId };

export async function fetchServerVaultStatuses(): Promise<VaultKeyStatus[]> {
  const res = await authorizedFetch('/api/security/keys');
  if (res.status === 401) {
    throw new Error('Autentifică-te cu Google sau deblochează sesiunea locală pentru a accesa seiful criptat.');
  }
  if (!res.ok) {
    throw new Error('Nu s-a putut verifica starea seifului criptat de pe server.');
  }
  return (await res.json()) as VaultKeyStatus[];
}

export async function saveServerVaultKey(
  provider: VaultProviderId,
  apiKey: string,
): Promise<VaultKeyStatus> {
  const res = await authorizedFetch(`/api/security/keys/${encodeURIComponent(provider)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });
  const payload = (await res.json().catch(() => ({}))) as VaultKeyStatus & { error?: string };
  if (!res.ok) {
    throw new Error(payload.error || 'Nu s-a putut salva cheia în seiful criptat.');
  }
  return payload;
}

export async function deleteServerVaultKey(provider: VaultProviderId): Promise<void> {
  const res = await authorizedFetch(`/api/security/keys/${encodeURIComponent(provider)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 204) {
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || 'Nu s-a putut șterge cheia din seiful criptat.');
  }
}
