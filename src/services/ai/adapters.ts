/**
 * Adaptoare AI unificate pentru:
 * - Google Gemini (Server integrat prin /api/ai/gemini + cheie proprie criptată pe server via /api/ai/chat)
 * - Anthropic Claude (proxy securizat /api/ai/chat)
 * - OpenAI (proxy securizat /api/ai/chat)
 * - xAI Grok (proxy securizat /api/ai/chat)
 * - Endpoint local compatibil OpenAI (Ollama, LM Studio, llama.cpp pentru modele GGUF)
 *
 * Securitate: Nicio cheie API nu este stocată sau transmisă din browser către furnizorii externi.
 */
import { validateLocalAiEndpointUrl } from '../../utils/urlSanitizer';
import { authorizedFetch } from '../security/authClient';
import type {
  AiProviderDescriptor,
  AiProviderId,
  GeminiFunctionCallItem,
  GeminiToolDeclaration,
  IAiProviderAdapter,
} from './types';

export interface GeminiServerToolTurnResponse {
  text: string;
  functionCalls: GeminiFunctionCallItem[];
  modelContent: unknown;
  model: string;
}

export async function callGeminiServerWithTools(params: {
  contents: Array<Record<string, unknown>>;
  systemInstruction: string;
  model: string;
  toolDeclarations?: GeminiToolDeclaration[];
  timeoutMs?: number;
}): Promise<GeminiServerToolTurnResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), params.timeoutMs ?? 15000);
  try {
    const res = await authorizedFetch('/api/ai/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: params.contents,
        systemInstruction: params.systemInstruction,
        model: params.model,
        toolDeclarations: params.toolDeclarations,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      text?: string;
      functionCalls?: GeminiFunctionCallItem[];
      modelContent?: unknown;
      model?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(payload.error || `Eroare server Gemini (HTTP ${res.status}).`);
    }
    return {
      text: payload.text ?? '',
      functionCalls: Array.isArray(payload.functionCalls) ? payload.functionCalls : [],
      modelContent: payload.modelContent ?? null,
      model: payload.model || params.model,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export const AI_PROVIDER_DESCRIPTORS: Record<AiProviderId, AiProviderDescriptor> = {
  gemini_server: {
    id: 'gemini_server',
    label: 'Google Gemini (Server integrat)',
    subtitle: 'Folosește SDK-ul @google/genai configurat pe server, fără cheie introdusă în browser.',
    requiresApiKey: false,
    requiresBaseUrl: false,
    defaultModel: 'gemini-4-hydrogen',
  },
  gemini_direct: {
    id: 'gemini_direct',
    label: 'Google Gemini (Cheie criptată pe server)',
    subtitle: 'Cheia ta Gemini este criptată AES-256-GCM pe server și apelată prin proxy securizat.',
    requiresApiKey: true,
    requiresBaseUrl: false,
    defaultModel: 'gemini-4-hydrogen',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    subtitle: 'API Anthropic apelat prin proxy server-side cu cheia criptată în seif.',
    requiresApiKey: true,
    requiresBaseUrl: false,
    defaultModel: 'claude-sonnet-4-20250514',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    subtitle: 'API OpenAI apelat prin proxy server-side cu cheia criptată în seif.',
    requiresApiKey: true,
    requiresBaseUrl: false,
    defaultModel: 'gpt-4o-mini',
  },
  grok: {
    id: 'grok',
    label: 'xAI Grok',
    subtitle: 'API xAI apelat prin proxy server-side cu cheia criptată în seif.',
    requiresApiKey: true,
    requiresBaseUrl: false,
    defaultModel: 'grok-3-mini',
  },
  local_openai: {
    id: 'local_openai',
    label: 'Endpoint Local (Ollama / LM Studio / llama.cpp)',
    subtitle: 'Modele locale GGUF prin URL local compatibil OpenAI (/v1/chat/completions).',
    requiresApiKey: false,
    requiresBaseUrl: true,
    defaultModel: 'llama3.1:8b',
    defaultBaseUrl: 'http://localhost:11434/v1',
  },
};

class GeminiServerAdapter implements IAiProviderAdapter {
  readonly descriptor = AI_PROVIDER_DESCRIPTORS.gemini_server;

  async sendMessage({
    messages,
    systemInstruction,
    model,
  }: Parameters<IAiProviderAdapter['sendMessage']>[0]): Promise<string> {
    const res = await authorizedFetch('/api/ai/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, systemInstruction, model }),
    });
    const payload = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
    if (!res.ok) {
      throw new Error(payload.error || `Eroare server Gemini (HTTP ${res.status}).`);
    }
    if (!payload.text) {
      throw new Error('Serverul Gemini nu a returnat niciun text.');
    }
    return payload.text;
  }
}

class ServerProxiedAiAdapter implements IAiProviderAdapter {
  readonly descriptor: AiProviderDescriptor;
  private readonly providerId: 'gemini_direct' | 'anthropic' | 'openai' | 'grok';

  constructor(providerId: 'gemini_direct' | 'anthropic' | 'openai' | 'grok') {
    this.providerId = providerId;
    this.descriptor = AI_PROVIDER_DESCRIPTORS[providerId];
  }

  async sendMessage({
    messages,
    systemInstruction,
    model,
  }: Parameters<IAiProviderAdapter['sendMessage']>[0]): Promise<string> {
    const res = await authorizedFetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: this.providerId,
        model: model || this.descriptor.defaultModel,
        systemInstruction,
        messages,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
    if (!res.ok) {
      throw new Error(
        payload.error || `Eroare ${this.descriptor.label} (HTTP ${res.status}).`,
      );
    }
    if (!payload.text) {
      throw new Error(`${this.descriptor.label} nu a returnat niciun mesaj.`);
    }
    return payload.text;
  }
}

class LocalOpenAiAdapter implements IAiProviderAdapter {
  readonly descriptor = AI_PROVIDER_DESCRIPTORS.local_openai;

  async sendMessage({
    messages,
    systemInstruction,
    model,
    baseUrl,
  }: Parameters<IAiProviderAdapter['sendMessage']>[0]): Promise<string> {
    const rawEndpoint = baseUrl || this.descriptor.defaultBaseUrl || '';
    const validated = validateLocalAiEndpointUrl(rawEndpoint);
    if (!validated.ok) {
      throw new Error(validated.error);
    }

    const url = validated.url.endsWith('/chat/completions')
      ? validated.url
      : `${validated.url}/chat/completions`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || this.descriptor.defaultModel,
        messages: [
          { role: 'system', content: systemInstruction },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(
        payload.error?.message || `Eroare ${this.descriptor.label} (HTTP ${res.status}).`,
      );
    }
    const text = payload.choices?.[0]?.message?.content;
    if (!text) throw new Error(`${this.descriptor.label} nu a returnat niciun mesaj.`);
    return text;
  }
}

const ADAPTERS: Record<AiProviderId, IAiProviderAdapter> = {
  gemini_server: new GeminiServerAdapter(),
  gemini_direct: new ServerProxiedAiAdapter('gemini_direct'),
  anthropic: new ServerProxiedAiAdapter('anthropic'),
  openai: new ServerProxiedAiAdapter('openai'),
  grok: new ServerProxiedAiAdapter('grok'),
  local_openai: new LocalOpenAiAdapter(),
};

export function getAiAdapter(providerId: AiProviderId): IAiProviderAdapter {
  return ADAPTERS[providerId] ?? ADAPTERS.gemini_server;
}
