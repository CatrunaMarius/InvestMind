/**
 * Utilitare de validare strictă a datelor primite pe server (Express routes).
 * Previne injecții, simboluri malformate, payload-uri supradimensionate,
 * poluare de prototip și SSRF.
 */
import { VAULT_PROVIDER_IDS, type VaultProviderId } from './secretVault';

const TICKER_REGEX = /^[A-Z0-9][A-Z0-9._-]{0,14}$/;
const MODEL_REGEX = /^[a-zA-Z0-9._:/-]{2,80}$/;
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type MarketProxyProviderId = 'fmp' | 'alphavantage' | 'finnhub';
export type AiProxyProviderId = 'gemini_direct' | 'anthropic' | 'openai' | 'grok';

export function hasUnsafePrototypeKeys(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafePrototypeKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (UNSAFE_OBJECT_KEYS.has(key)) return true;
    if (hasUnsafePrototypeKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export function validateVaultProvider(raw: unknown): VaultProviderId | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  return (VAULT_PROVIDER_IDS as readonly string[]).includes(normalized)
    ? (normalized as VaultProviderId)
    : null;
}

export function validateApiKeyInput(
  raw: unknown,
): { ok: true; key: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Cheia API trebuie să fie un șir de caractere.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 512) {
    return {
      ok: false,
      error: 'Cheia API trebuie să conțină între 8 și 512 caractere.',
    };
  }
  if (/[\r\n\0\t]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Cheia API conține caractere de control nepermise.',
    };
  }
  return { ok: true, key: trimmed };
}

export function validateTickerSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return TICKER_REGEX.test(upper) ? upper : null;
}

export function validateMarketProxyProvider(raw: unknown): MarketProxyProviderId | null {
  if (raw === 'fmp' || raw === 'alphavantage' || raw === 'finnhub') return raw;
  return null;
}

export interface ValidatedAiChatRequest {
  provider: AiProxyProviderId;
  model: string;
  systemInstruction: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

const DEFAULT_MODEL_BY_AI_PROXY: Record<AiProxyProviderId, string> = {
  gemini_direct: 'gemini-4-hydrogen',
  anthropic: 'claude-sonnet-4-20250514',
  openai: 'gpt-4o-mini',
  grok: 'grok-3-mini',
};

export function validateAiChatRequest(
  body: unknown,
): { ok: true; data: ValidatedAiChatRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafePrototypeKeys(body)) {
    return { ok: false, error: 'Payload JSON invalid pentru cererea AI.' };
  }
  const rec = body as Record<string, unknown>;
  const provider = rec.provider;
  if (
    provider !== 'gemini_direct' &&
    provider !== 'anthropic' &&
    provider !== 'openai' &&
    provider !== 'grok'
  ) {
    return { ok: false, error: 'Furnizorul AI solicitat nu este suportat de proxy-ul securizat.' };
  }

  if (!Array.isArray(rec.messages) || rec.messages.length === 0 || rec.messages.length > 40) {
    return { ok: false, error: 'Lista de mesaje trebuie să conțină între 1 și 40 de elemente.' };
  }

  const cleanMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const item of rec.messages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Format invalid pentru un mesaj din conversație.' };
    }
    const msg = item as Record<string, unknown>;
    const role = msg.role === 'assistant' ? 'assistant' : msg.role === 'user' ? 'user' : null;
    if (!role || typeof msg.content !== 'string' || msg.content.trim().length === 0) {
      return { ok: false, error: 'Fiecare mesaj trebuie să aibă rol valid și conținut nevid.' };
    }
    cleanMessages.push({
      role,
      content: msg.content.slice(0, 20_000),
    });
  }

  const rawModel = typeof rec.model === 'string' ? rec.model.trim() : '';
  const model = rawModel && MODEL_REGEX.test(rawModel)
    ? rawModel
    : DEFAULT_MODEL_BY_AI_PROXY[provider];

  const systemInstruction =
    typeof rec.systemInstruction === 'string' ? rec.systemInstruction.slice(0, 20_000) : '';

  return {
    ok: true,
    data: {
      provider,
      model,
      systemInstruction,
      messages: cleanMessages,
    },
  };
}

export function validateSafePySuffix(rawUrl: string): string | null {
  const cleaned = rawUrl.trim();
  if (!cleaned.startsWith('/')) return null;
  if (cleaned.includes('..') || /[\r\n\0\\]/.test(cleaned) || cleaned.startsWith('//')) {
    return null;
  }
  return cleaned;
}
