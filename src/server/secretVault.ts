/**
 * Seif criptografic server-side pentru cheile API InvestMind.
 * Folosește criptare autentificată AES-256-GCM (crypto nativ Node.js) și cheie master
 * derivată prin scrypt din ENCRYPTION_MASTER_KEY sau dintr-un fișier local restricționat (0o600).
 * Cheile în clar nu părăsesc niciodată serverul și nu sunt returnate către browser.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const VAULT_PROVIDER_IDS = [
  'gemini',
  'anthropic',
  'openai',
  'grok',
  'fmp',
  'alphavantage',
  'finnhub',
] as const;

export type VaultProviderId = (typeof VAULT_PROVIDER_IDS)[number];

export interface VaultKeyStatus {
  provider: VaultProviderId;
  configured: boolean;
  maskedPreview: string | null;
  updatedAt: string | null;
}

interface EncryptedVaultEntry {
  iv: string;
  tag: string;
  ciphertext: string;
  maskedPreview: string;
  updatedAt: string;
}

interface VaultFilePayload {
  version: 1;
  entries: Partial<Record<VaultProviderId, EncryptedVaultEntry>>;
}

const VAULT_SALT = 'investmind-aes256gcm-vault-v1';

export function maskApiKeyPreview(plaintext: string): string {
  const cleaned = plaintext.trim();
  if (cleaned.length <= 8) return '****';
  return `${cleaned.slice(0, 4)}...${cleaned.slice(-4)}`;
}

function deriveAesKey(masterSecret: string): Buffer {
  return crypto.scryptSync(masterSecret, VAULT_SALT, 32);
}

export class ServerSecretVault {
  private readonly vaultFilePath: string;
  private readonly masterKeyPath: string;
  private readonly aesKey: Buffer;

  constructor(options?: { vaultDir?: string; masterSecret?: string }) {
    const dir = path.resolve(
      options?.vaultDir || process.env.INVESTMIND_VAULT_DIR || path.join(process.cwd(), 'data'),
    );
    fs.mkdirSync(dir, { recursive: true });
    this.vaultFilePath = path.join(dir, 'investmind-keys.vault.json');
    this.masterKeyPath = path.join(dir, '.investmind-master.key');
    this.aesKey = this.resolveMasterAesKey(options?.masterSecret ?? process.env.ENCRYPTION_MASTER_KEY);
  }

  private resolveMasterAesKey(envSecret?: string): Buffer {
    const trimmed = typeof envSecret === 'string' ? envSecret.trim() : '';
    if (trimmed.length > 0) {
      return deriveAesKey(trimmed);
    }
    if (fs.existsSync(this.masterKeyPath)) {
      const existing = fs.readFileSync(this.masterKeyPath, 'utf8').trim();
      if (existing.length >= 32) {
        return deriveAesKey(existing);
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(this.masterKeyPath, generated, { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(this.masterKeyPath, 0o600);
    } catch {
      // Ignorăm pe sisteme de fișiere unde chmod nu este aplicabil
    }
    return deriveAesKey(generated);
  }

  private readStore(): VaultFilePayload {
    if (!fs.existsSync(this.vaultFilePath)) {
      return { version: 1, entries: {} };
    }
    try {
      const raw = fs.readFileSync(this.vaultFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<VaultFilePayload>;
      if (parsed && parsed.version === 1 && parsed.entries && typeof parsed.entries === 'object') {
        return { version: 1, entries: { ...parsed.entries } };
      }
    } catch {
      // Dacă fișierul e corupt, pornim cu un seif curat fără a bloca serverul
    }
    return { version: 1, entries: {} };
  }

  private writeStore(payload: VaultFilePayload): void {
    const tmpPath = `${this.vaultFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.vaultFilePath);
    try {
      fs.chmodSync(this.vaultFilePath, 0o600);
    } catch {
      // noop
    }
  }

  public saveKey(provider: VaultProviderId, plaintextKey: string): VaultKeyStatus {
    const cleaned = plaintextKey.trim();
    if (cleaned.length < 8) {
      throw new Error('Cheia API este prea scurtă (minim 8 caractere).');
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.aesKey, iv);
    const encrypted = Buffer.concat([cipher.update(cleaned, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const updatedAt = new Date().toISOString();
    const maskedPreview = maskApiKeyPreview(cleaned);

    const store = this.readStore();
    store.entries[provider] = {
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: encrypted.toString('base64'),
      maskedPreview,
      updatedAt,
    };
    this.writeStore(store);

    return {
      provider,
      configured: true,
      maskedPreview,
      updatedAt,
    };
  }

  public getDecryptedKey(provider: VaultProviderId): string | null {
    const store = this.readStore();
    const entry = store.entries[provider];
    if (!entry) return null;
    try {
      const iv = Buffer.from(entry.iv, 'base64');
      const tag = Buffer.from(entry.tag, 'base64');
      const ciphertext = Buffer.from(entry.ciphertext, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.aesKey, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      return null;
    }
  }

  public deleteKey(provider: VaultProviderId): boolean {
    const store = this.readStore();
    if (!store.entries[provider]) return false;
    delete store.entries[provider];
    this.writeStore(store);
    return true;
  }

  public listStatuses(): VaultKeyStatus[] {
    const store = this.readStore();
    return VAULT_PROVIDER_IDS.map((provider) => {
      const entry = store.entries[provider];
      return {
        provider,
        configured: Boolean(entry),
        maskedPreview: entry?.maskedPreview ?? null,
        updatedAt: entry?.updatedAt ?? null,
      };
    });
  }
}
