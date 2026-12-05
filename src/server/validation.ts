/**
 * Utilitare de validare strictă bazate pe Zod pentru toate rutele Express.
 * Previne câmpuri necunoscute (.strict()), injecții, simboluri malformate,
 * payload-uri supradimensionate, poluare de prototip și SSRF.
 */
import { z } from 'zod';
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

const vaultKeyBodySchema = z
  .object({
    apiKey: z
      .string({ message: 'Cheia API trebuie să fie un șir de caractere.' })
      .trim()
      .min(8, 'Cheia API trebuie să conțină între 8 și 512 caractere.')
      .max(512, 'Cheia API trebuie să conțină între 8 și 512 caractere.')
      .refine((v) => !/[\r\n\0\t]/.test(v), {
        message: 'Cheia API conține caractere de control nepermise.',
      }),
  })
  .strict();

export function validateVaultKeyPayload(
  body: unknown,
): { ok: true; key: string } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafePrototypeKeys(body)) {
    return { ok: false, error: 'Payload JSON invalid pentru cheia API.' };
  }
  const parsed = vaultKeyBodySchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || 'Cheie API invalidă.' };
  }
  return { ok: true, key: parsed.data.apiKey };
}

export function validateApiKeyInput(
  raw: unknown,
): { ok: true; key: string } | { ok: false; error: string } {
  return validateVaultKeyPayload({ apiKey: raw });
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

const aiChatMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(20_000),
  })
  .strict();

const aiChatBodySchema = z
  .object({
    provider: z.enum(['gemini_direct', 'anthropic', 'openai', 'grok']),
    model: z.string().trim().regex(MODEL_REGEX).optional(),
    systemInstruction: z.string().max(20_000).optional(),
    messages: z.array(aiChatMessageSchema).min(1).max(40),
  })
  .strict();

export function validateAiChatRequest(
  body: unknown,
): { ok: true; data: ValidatedAiChatRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafePrototypeKeys(body)) {
    return { ok: false, error: 'Payload JSON invalid pentru cererea AI.' };
  }
  const parsed = aiChatBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Payload invalid pentru cererea AI.',
    };
  }
  const { provider, model, systemInstruction, messages } = parsed.data;
  return {
    ok: true,
    data: {
      provider,
      model: model || DEFAULT_MODEL_BY_AI_PROXY[provider],
      systemInstruction: systemInstruction ?? '',
      messages,
    },
  };
}

const geminiPartSchema = z
  .object({
    text: z.string().max(20_000).optional(),
    functionCall: z.record(z.string(), z.unknown()).optional(),
    functionResponse: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

const geminiContentSchema = z
  .object({
    role: z.enum(['user', 'model']),
    parts: z.array(geminiPartSchema).min(1).max(20),
  })
  .strict();

const geminiToolDeclSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().max(1000).optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const geminiServerBodySchema = z
  .object({
    model: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).optional(),
    systemInstruction: z.string().max(16_000).optional(),
    messages: z.array(aiChatMessageSchema).min(1).max(40).optional(),
    contents: z.array(geminiContentSchema).min(1).max(40).optional(),
    toolDeclarations: z.array(geminiToolDeclSchema).max(20).optional(),
  })
  .strict()
  .refine((v) => (v.contents && v.contents.length > 0) || (v.messages && v.messages.length > 0), {
    message: 'Lista de mesaje sau contents este invalidă sau goală.',
  });

export function validateGeminiServerRequest(
  body: unknown,
):
  | { ok: true; data: z.infer<typeof geminiServerBodySchema> }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafePrototypeKeys(body)) {
    return { ok: false, error: 'Payload JSON invalid pentru Gemini.' };
  }
  const parsed = geminiServerBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Payload invalid pentru /api/ai/gemini.',
    };
  }
  return { ok: true, data: parsed.data };
}

const summarizeNewsItemSchema = z
  .object({
    title: z.string().max(300).optional(),
    summary: z.string().max(1000).optional(),
    publishedAt: z.string().max(64).optional(),
    sentiment: z.enum(['pozitiv', 'neutru', 'negativ']).optional(),
  })
  .strict();

const summarizeNewsBodySchema = z
  .object({
    ticker: z.string().trim().min(1).max(20),
    companyName: z.string().trim().max(120).optional(),
    title: z.string().max(300).optional(),
    summary: z.string().max(1000).optional(),
    publisher: z.string().max(120).optional(),
    publishedAt: z.string().max(64).optional(),
    mode: z.enum(['single', 'digest']).optional(),
    items: z.array(summarizeNewsItemSchema).max(10).optional(),
  })
  .strict();

export function validateSummarizeNewsRequest(
  body: unknown,
):
  | { ok: true; data: z.infer<typeof summarizeNewsBodySchema> & { safeTicker: string } }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafePrototypeKeys(body)) {
    return { ok: false, error: 'Payload JSON invalid pentru rezumarea știrilor.' };
  }
  const parsed = summarizeNewsBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Payload invalid pentru rezumarea știrilor.',
    };
  }
  const safeTicker = validateTickerSymbol(parsed.data.ticker);
  if (!safeTicker) {
    return { ok: false, error: 'Simbolul companiei este invalid sau lipsește.' };
  }
  return { ok: true, data: { ...parsed.data, safeTicker } };
}

const companyInsightsBodySchema = z
  .object({
    mode: z.enum(['transcript', 'bull_bear']),
    ticker: z.string().trim().min(1).max(20),
    companyName: z.string().trim().max(120).optional(),
    contextSummary: z.string().max(6000).optional(),
  })
  .strict();

export function validateCompanyInsightsRequest(
  body: unknown,
):
  | { ok: true; data: z.infer<typeof companyInsightsBodySchema> & { safeTicker: string } }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body) || hasUnsafePrototypeKeys(body)) {
    return { ok: false, error: 'Payload JSON invalid pentru analiza companiei.' };
  }
  const parsed = companyInsightsBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Payload invalid pentru analiza companiei.',
    };
  }
  const safeTicker = validateTickerSymbol(parsed.data.ticker);
  if (!safeTicker) {
    return { ok: false, error: 'Simbolul companiei este invalid sau lipsește.' };
  }
  return { ok: true, data: { ...parsed.data, safeTicker } };
}

export function validateSafePySuffix(rawUrl: string): string | null {
  const cleaned = rawUrl.trim();
  if (!cleaned.startsWith('/')) return null;
  if (cleaned.includes('..') || /[\r\n\0\\]/.test(cleaned) || cleaned.startsWith('//')) {
    return null;
  }
  return cleaned;
}

/**
 * Elimină parametrul owner_id din query și body înainte de a transmite cererea către FastAPI,
 * astfel încât identitatea să provină exclusiv din tokenul Bearer verificat.
 */
export function sanitizePyForwardPath(safeSuffix: string): string {
  const [pathname, query = ''] = safeSuffix.split('?', 2);
  if (!query) return pathname;
  const params = new URLSearchParams(query);
  params.delete('owner_id');
  const nextQuery = params.toString();
  return nextQuery ? `${pathname}?${nextQuery}` : pathname;
}
