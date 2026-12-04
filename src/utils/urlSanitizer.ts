/**
 * Utilitare de validare și sanitizare a URL-urilor în frontend,
 * prevenind protocoale periculoase (javascript:, data:, vbscript:) și URL-uri malformate.
 */

export function sanitizeExternalHttpUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateLocalAiEndpointUrl(
  rawUrl: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) {
    return {
      ok: false,
      error: 'URL invalid. Folosește doar http:// sau https:// fără credențiale în URL.',
    };
  }
  const parsed = new URL(safe);
  const host = parsed.hostname.toLowerCase();
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === 'host.docker.internal' ||
    host.endsWith('.local') ||
    host.startsWith('192.168.') ||
    host.startsWith('10.');
  if (!isLocalHost) {
    return {
      ok: false,
      error:
        'Endpoint-ul local GGUF/Ollama trebuie să indice spre localhost, 127.0.0.1 sau rețeaua locală.',
    };
  }
  return { ok: true, url: safe.replace(/\/+$/, '') };
}
