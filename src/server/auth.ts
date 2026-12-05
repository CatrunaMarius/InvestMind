/**
 * Serviciu de autentificare server-side pentru InvestMind (Faza 1 — Securitate):
 * - Mod local (implicit): generează la prima pornire un token aleator pe 256 biți salvat în data/
 *   cu permisiuni 0o600 și verificat prin comparație în timp constant (Authorization: Bearer ...).
 * - Mod cont (opțional): verifică tokenuri Firebase ID pe server prin firebase-admin
 *   și extrage ownerId strict din tokenul verificat (uid), niciodată din query/body.
 * - Proxy intern FastAPI: emite tokenuri scurte semnate HMAC-SHA256 (im1.<payload>.<sig>)
 *   folosind secretul local comun pentru a delega identitatea autentificată către FastAPI.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface AuthenticatedUser {
  ownerId: string;
  mode: 'local' | 'firebase';
  email?: string;
}

export type FirebaseIdTokenVerifier = (
  idToken: string,
) => Promise<{ uid: string; email?: string }>;

const SAFE_OWNER_ID_REGEX = /^[A-Za-z0-9_.:-]{1,128}$/;

export function sanitizeOwnerId(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned || !SAFE_OWNER_ID_REGEX.test(cleaned)) {
    throw new Error('Identificator de utilizator invalid.');
  }
  return cleaned;
}

function readFirebaseProjectIdFromDisk(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return undefined;
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
    return typeof raw.projectId === 'string' && raw.projectId.trim().length > 0
      ? raw.projectId.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function defaultFirebaseIdTokenVerifier(): FirebaseIdTokenVerifier {
  return async (idToken: string) => {
    const projectId = readFirebaseProjectIdFromDisk();
    if (!projectId) {
      throw new Error('Proiectul Firebase nu este configurat pe server.');
    }
    const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
    const decoded = await getAuth(app).verifyIdToken(idToken, true);
    if (!decoded.uid || !SAFE_OWNER_ID_REGEX.test(decoded.uid)) {
      throw new Error('Token Firebase fără identificator valid.');
    }
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
    };
  };
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export class ServerAuthService {
  public readonly tokenFilePath: string;
  private readonly localToken: string;
  private readonly verifyFirebaseToken: FirebaseIdTokenVerifier;

  constructor(options?: {
    dataDir?: string;
    tokenFilePath?: string;
    localToken?: string;
    verifyFirebaseToken?: FirebaseIdTokenVerifier;
  }) {
    const baseDir = path.resolve(
      options?.dataDir || process.env.INVESTMIND_VAULT_DIR || path.join(process.cwd(), 'data'),
    );
    this.tokenFilePath = path.resolve(
      options?.tokenFilePath ||
        process.env.INVESTMIND_AUTH_TOKEN_FILE ||
        path.join(baseDir, '.investmind-local.token'),
    );
    this.localToken = this.resolveOrCreateLocalToken(
      options?.localToken ?? process.env.INVESTMIND_LOCAL_AUTH_TOKEN,
    );
    this.verifyFirebaseToken = options?.verifyFirebaseToken ?? defaultFirebaseIdTokenVerifier();
  }

  private resolveOrCreateLocalToken(envToken?: string): string {
    const fromEnv = typeof envToken === 'string' ? envToken.trim() : '';
    if (fromEnv.length >= 24) {
      return fromEnv;
    }

    fs.mkdirSync(path.dirname(this.tokenFilePath), { recursive: true });
    if (fs.existsSync(this.tokenFilePath)) {
      const existing = fs.readFileSync(this.tokenFilePath, 'utf8').trim();
      if (existing.length >= 24) {
        try {
          fs.chmodSync(this.tokenFilePath, 0o600);
        } catch {
          // noop pe sisteme fără permisiuni POSIX
        }
        return existing;
      }
    }

    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(this.tokenFilePath, `${generated}\n`, { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(this.tokenFilePath, 0o600);
    } catch {
      // noop
    }
    return generated;
  }

  public getLocalToken(): string {
    return this.localToken;
  }

  public async verifyBearerHeader(authHeader: unknown): Promise<AuthenticatedUser | null> {
    if (typeof authHeader !== 'string') return null;
    const match = authHeader.match(/^Bearer\s+(\S+)$/i);
    if (!match) return null;
    const token = match[1].trim();
    if (!token || token.length > 8192) return null;

    if (constantTimeEqualStrings(token, this.localToken)) {
      return {
        ownerId: 'default',
        mode: 'local',
      };
    }

    try {
      const verified = await this.verifyFirebaseToken(token);
      if (!verified?.uid || !SAFE_OWNER_ID_REGEX.test(verified.uid)) {
        return null;
      }
      return {
        ownerId: verified.uid,
        mode: 'firebase',
        email: verified.email,
      };
    } catch {
      return null;
    }
  }

  /**
   * Emite un token scurt semnat HMAC-SHA256 pentru comunicarea internă Express -> FastAPI,
   * transmițând exclusiv ownerId-ul verificat pe server.
   */
  public createUpstreamToken(user: AuthenticatedUser, ttlSeconds = 60): string {
    if (user.mode === 'local' && user.ownerId === 'default') {
      return this.localToken;
    }
    const now = Math.floor(Date.now() / 1000);
    const payloadJson = JSON.stringify({
      sub: sanitizeOwnerId(user.ownerId),
      mode: user.mode,
      iat: now,
      exp: now + Math.max(10, ttlSeconds),
    });
    const payloadB64 = Buffer.from(payloadJson, 'utf8').toString('base64url');
    const sigB64 = crypto
      .createHmac('sha256', this.localToken)
      .update(payloadB64)
      .digest('base64url');
    return `im1.${payloadB64}.${sigB64}`;
  }
}
