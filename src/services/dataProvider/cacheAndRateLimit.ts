/**
 * Cache în memorie cu TTL + protecție simplă de rate-limiting per sursă de date.
 */
import { DataProviderError } from './IDataProvider';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  storedAt: string;
}

export class TtlCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private readonly defaultTtlMs: number;

  constructor(defaultTtlMs = 5 * 60 * 1000) {
    this.defaultTtlMs = defaultTtlMs;
  }

  get<T>(key: string): { value: T; storedAt: string } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return { value: entry.value as T, storedAt: entry.storedAt };
  }

  set<T>(key: string, value: T, ttlMs = this.defaultTtlMs): string {
    const storedAt = new Date().toISOString();
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
      storedAt,
    });
    return storedAt;
  }

  clear(): void {
    this.store.clear();
  }
}

export class RateLimitGuard {
  private timestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 30, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  consume(sourceLabel: string): void {
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);
    if (this.timestamps.length >= this.maxRequests) {
      throw new DataProviderError(
        `Limită de rată atinsă pentru ${sourceLabel}. Așteaptă câteva secunde sau folosește datele din cache.`,
        'RATE_LIMIT',
      );
    }
    this.timestamps.push(now);
  }
}
