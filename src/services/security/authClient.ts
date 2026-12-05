/**
 * Client in-memory pentru autentificarea cererilor către serverul Express / FastAPI.
 * Tokenul local NU este salvat niciodată în localStorage/sessionStorage — există doar în memoria sesiunii
 * sau provine din Firebase ID Token al utilizatorului autentificat.
 */

type FirebaseTokenGetter = () => Promise<string | null>;

let inMemoryLocalToken: string | null = null;
let firebaseTokenGetter: FirebaseTokenGetter | null = null;

export function registerFirebaseTokenGetter(getter: FirebaseTokenGetter | null): void {
  firebaseTokenGetter = getter;
}

export function setLocalSessionToken(token: string | null): void {
  const cleaned = typeof token === 'string' ? token.trim() : '';
  inMemoryLocalToken = cleaned.length > 0 ? cleaned : null;
}

export function clearLocalSessionToken(): void {
  inMemoryLocalToken = null;
}

export function hasLocalSessionToken(): boolean {
  return Boolean(inMemoryLocalToken);
}

export async function resolveClientBearerToken(): Promise<string | null> {
  if (firebaseTokenGetter) {
    try {
      const fbToken = await firebaseTokenGetter();
      if (fbToken && fbToken.trim().length > 0) {
        return fbToken.trim();
      }
    } catch {
      // Dacă nu există sesiune Firebase activă, continuăm cu tokenul local din memorie
    }
  }
  return inMemoryLocalToken;
}

export async function authorizedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Authorization')) {
    const token = await resolveClientBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return fetch(input, { ...init, headers });
}

export async function verifyAndUnlockLocalSession(candidateToken: string): Promise<{
  mode: 'local' | 'firebase';
  ownerId: string;
}> {
  const cleaned = candidateToken.trim();
  if (cleaned.length < 16) {
    throw new Error('Tokenul de acces local este prea scurt.');
  }
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cleaned}`,
    },
  });
  const payload = (await res.json().catch(() => ({}))) as {
    authenticated?: boolean;
    mode?: 'local' | 'firebase';
    ownerId?: string;
    error?: string;
  };
  if (!res.ok || !payload.authenticated) {
    throw new Error(
      payload.error || 'Tokenul introdus nu a fost acceptat de server (401).',
    );
  }
  inMemoryLocalToken = cleaned;
  return {
    mode: payload.mode === 'firebase' ? 'firebase' : 'local',
    ownerId: payload.ownerId || 'default',
  };
}
