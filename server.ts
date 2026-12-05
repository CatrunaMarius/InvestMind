/**
 * InvestMind Server Entry Point (Express + Vite Middleware)
 * Rulează pe portul 3000 și oferă:
 * - Autentificare obligatorie (token local 0o600 sau Firebase ID token via firebase-admin)
 * - Seif criptat server-side (AES-256-GCM) izolat pe utilizator autentificat
 * - Rate limiting pe /api/ai/* (implicit 30 cereri/minut) și CORS strict + CSP
 * - Validare strictă Zod pe toate payload-urile și proxy intern autentificat către FastAPI
 */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type, type Content, type FunctionDeclaration } from '@google/genai';
import { ServerAuthService, type AuthenticatedUser, type FirebaseIdTokenVerifier } from './src/server/auth';
import { SlidingWindowRateLimiter } from './src/server/rateLimit';
import { ServerSecretVault } from './src/server/secretVault';
import {
  hasUnsafePrototypeKeys,
  sanitizePyForwardPath,
  validateAiChatRequest,
  validateCompanyInsightsRequest,
  validateGeminiServerRequest,
  validateMarketProxyProvider,
  validateSafePySuffix,
  validateSummarizeNewsRequest,
  validateTickerSymbol,
  validateVaultKeyPayload,
  validateVaultProvider,
} from './src/server/validation';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function parseAllowedOrigins(rawAllowed?: string, appUrl?: string): Set<string> {
  const origins = new Set<string>();
  const candidates = [
    ...(typeof rawAllowed === 'string' ? rawAllowed.split(',') : []),
    ...(typeof appUrl === 'string' && appUrl.trim() ? [appUrl] : []),
  ];
  for (const item of candidates) {
    const trimmed = item.trim();
    if (!trimmed || trimmed === '*') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignorăm valorile care nu sunt URL-uri valide
    }
  }
  return origins;
}

export function buildContentSecurityPolicy(productionMode: boolean): string {
  const scriptSrc = productionMode
    ? "'self' https://apis.google.com https://accounts.google.com"
    : "'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://accounts.google.com";
  const connectSrc = productionMode
    ? "'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com http://localhost:* http://127.0.0.1:*"
    : "'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
  ].join('; ');
}

export interface CreateExpressAppOptions {
  dataDir?: string;
  tokenFilePath?: string;
  localToken?: string;
  masterSecret?: string;
  pythonBackendUrl?: string;
  allowedOrigins?: string;
  appUrl?: string;
  aiRateLimitPerMinute?: number;
  aiRateLimitWindowMs?: number;
  verifyFirebaseToken?: FirebaseIdTokenVerifier;
  fetchImpl?: typeof fetch;
  geminiApiKey?: string;
  productionMode?: boolean;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15_000,
  fetchImpl: typeof fetch = fetch,
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function createExpressApp(options: CreateExpressAppOptions = {}): {
  app: Express;
  authService: ServerAuthService;
  secretVault: ServerSecretVault;
} {
  const prodMode = options.productionMode ?? isProduction;
  const pythonBackendUrl = (
    options.pythonBackendUrl ||
    process.env.PYTHON_BACKEND_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;

  const secretVault = new ServerSecretVault({
    vaultDir: options.dataDir,
    masterSecret: options.masterSecret,
  });
  const authService = new ServerAuthService({
    dataDir: options.dataDir,
    tokenFilePath: options.tokenFilePath,
    localToken: options.localToken,
    verifyFirebaseToken: options.verifyFirebaseToken,
  });

  const aiLimit = Math.max(
    1,
    options.aiRateLimitPerMinute ?? (Number(process.env.AI_RATE_LIMIT_PER_MIN) || 30),
  );
  const aiWindowMs = Math.max(1000, options.aiRateLimitWindowMs ?? 60_000);
  const aiRateLimiter = new SlidingWindowRateLimiter(aiLimit, aiWindowMs);

  const allowedOrigins = parseAllowedOrigins(
    options.allowedOrigins ?? process.env.ALLOWED_ORIGINS,
    options.appUrl ?? process.env.APP_URL,
  );
  const cspHeader = buildContentSecurityPolicy(prodMode);

  const resolveGeminiServerKey = () =>
    (options.geminiApiKey !== undefined ? options.geminiApiKey : process.env.GEMINI_API_KEY)?.trim() || '';

  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', cspHeader);
    next();
  });

  // CORS strict pentru /api/* (fără wildcard '*'; permite doar same-origin sau originile din ALLOWED_ORIGINS / APP_URL)
  app.use('/api', (req, res, next) => {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.trim().length > 0) {
      res.setHeader('Vary', 'Origin');
      const hostHeader = req.headers.host;
      const sameOrigin = hostHeader ? `${req.protocol}://${hostHeader}` : '';
      const isAllowed = originHeader === sameOrigin || allowedOrigins.has(originHeader);
      if (!isAllowed) {
        res.status(403).json({
          error: 'Origine respinsă de politica strictă CORS.',
          code: 'CORS_FORBIDDEN',
        });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '512kb' }));

  // Tratare sigură pentru JSON malformat sau payload prea mare fără expunere de stack trace
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: unknown }).type === 'entity.too.large'
    ) {
      res.status(413).json({ error: 'Payload-ul depășește limita maximă admisă (512 KB).' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Corp JSON invalid sau malformat.' });
      return;
    }
    next(err);
  });

  const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = await authService.verifyBearerHeader(req.headers.authorization);
    if (!user) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="InvestMind"');
      res.status(401).json({
        error: 'Autentificare necesară. Furnizează un token Bearer valid.',
        code: 'UNAUTHORIZED',
      });
      return;
    }
    req.authUser = user;
    next();
  };

  const enforceAiRateLimit = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const ownerKey = req.authUser?.ownerId || req.ip || 'anonymous';
    const result = aiRateLimiter.consume(`${ownerKey}:${req.ip || ''}`);
    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.status(429).json({
        error: `Ai depășit limita de ${result.limit} cereri AI pe minut. Reîncearcă peste ${result.retryAfterSeconds} secunde.`,
        code: 'RATE_LIMITED',
      });
      return;
    }
    next();
  };

  // Healthcheck public fără expunere de secrete sau date personale
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      serverGeminiAvailable: resolveGeminiServerKey().length > 0,
      encryptedVaultReady: true,
      authRequired: true,
    });
  });

  // Verificare sesiune autentificată (fără a returna secretul)
  app.get('/api/auth/session', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    res.json({
      authenticated: true,
      mode: user.mode,
      ownerId: user.ownerId,
    });
  });

  // Seif criptat AES-256-GCM pentru chei API (izolat strict pe ownerId autentificat)
  app.get('/api/security/keys', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(secretVault.listStatuses(req.authUser!.ownerId));
  });

  app.put('/api/security/keys/:provider', requireAuth, (req: AuthenticatedRequest, res) => {
    const provider = validateVaultProvider(req.params.provider);
    if (!provider) {
      res.status(400).json({ error: 'Furnizor API necunoscut sau nepermis.' });
      return;
    }
    const validation = validateVaultKeyPayload(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    try {
      const status = secretVault.saveKey(provider, validation.key, req.authUser!.ownerId);
      res.json(status);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Nu s-a putut cripta cheia API.',
      });
    }
  });

  app.delete('/api/security/keys/:provider', requireAuth, (req: AuthenticatedRequest, res) => {
    const provider = validateVaultProvider(req.params.provider);
    if (!provider) {
      res.status(400).json({ error: 'Furnizor API necunoscut sau nepermis.' });
      return;
    }
    secretVault.deleteKey(provider, req.authUser!.ownerId);
    res.status(204).end();
  });

  // Proxy intern autentificat către backend-ul Python FastAPI (elimină orice owner_id client-side)
  app.use('/api/py', requireAuth, async (req: AuthenticatedRequest, res) => {
    const safeSuffix = validateSafePySuffix(req.url);
    if (!safeSuffix) {
      res.status(400).json({ detail: 'Cale API invalidă.' });
      return;
    }

    const forwardSuffix = sanitizePyForwardPath(safeSuffix);
    const targetUrl = `${pythonBackendUrl}${forwardSuffix}`;
    const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());

    let forwardBody: string | undefined;
    if (hasBody) {
      if (
        !req.body ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body) ||
        hasUnsafePrototypeKeys(req.body)
      ) {
        res.status(400).json({ detail: 'Payload JSON invalid.' });
        return;
      }
      const sanitizedObj = { ...(req.body as Record<string, unknown>) };
      delete sanitizedObj.owner_id;
      forwardBody = JSON.stringify(sanitizedObj);
    }

    const upstreamToken = authService.createUpstreamToken(req.authUser!);
    try {
      const upstream = await fetchWithTimeout(
        targetUrl,
        {
          method: req.method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${upstreamToken}`,
          },
          body: forwardBody,
        },
        15_000,
        fetchFn,
      );
      const contentType = upstream.headers.get('content-type') || 'application/json';
      if (upstream.status === 204) {
        res.status(204).end();
        return;
      }
      const text = await upstream.text();
      res.status(upstream.status).type(contentType).send(text);
    } catch {
      res.status(503).json({
        detail: 'Backend-ul Python FastAPI nu răspunde. Verifică dacă serviciul rulează.',
        code: 'UPSTREAM_UNAVAILABLE',
      });
    }
  });

  // Proxy securizat pentru furnizorii externi de date bursiere (cheile rămân criptate pe server)
  app.get('/api/market/:provider/profile/:ticker', requireAuth, async (req: AuthenticatedRequest, res) => {
    const provider = validateMarketProxyProvider(req.params.provider);
    if (!provider) {
      res.status(400).json({ error: 'Furnizor de date bursiere invalid.' });
      return;
    }
    const symbol = validateTickerSymbol(req.params.ticker);
    if (!symbol) {
      res.status(400).json({ error: 'Simbol bursier invalid.' });
      return;
    }

    const envKeys: Record<typeof provider, string | undefined> = {
      fmp: process.env.FMP_API_KEY,
      alphavantage: process.env.ALPHA_VANTAGE_API_KEY,
      finnhub: process.env.FINNHUB_API_KEY,
    };
    const apiKey =
      secretVault.getDecryptedKey(provider, req.authUser!.ownerId) ||
      envKeys[provider]?.trim() ||
      null;
    if (!apiKey) {
      res.status(400).json({
        code: 'CONFIG',
        error: `Cheia API pentru ${provider.toUpperCase()} nu este configurată în seiful criptat de pe server.`,
      });
      return;
    }

    try {
      if (provider === 'fmp') {
        const upstream = await fetchWithTimeout(
          `https://financialmodelingprep.com/api/v3/profile/${encodeURIComponent(symbol)}?apikey=${encodeURIComponent(apiKey)}`,
          { method: 'GET' },
          10_000,
          fetchFn,
        );
        if (upstream.status === 429) {
          res.status(429).json({ error: 'Limita de apeluri FMP a fost atinsă.' });
          return;
        }
        if (!upstream.ok) {
          res.status(502).json({ error: `FMP a răspuns cu HTTP ${upstream.status}.` });
          return;
        }
        const raw = (await upstream.json()) as Array<Record<string, unknown>>;
        if (!Array.isArray(raw) || raw.length === 0) {
          res.status(404).json({ error: `Nu există date FMP pentru simbolul ${symbol}.` });
          return;
        }
        const p = raw[0];
        const price = typeof p.price === 'number' ? p.price : 0;
        res.json({
          ticker: symbol,
          name: String(p.companyName ?? symbol),
          exchange: String(p.exchangeShortName ?? 'indisponibil'),
          sector: String(p.sector ?? 'indisponibil'),
          country: String(p.country ?? 'indisponibil'),
          currency: p.currency === 'EUR' ? 'EUR' : p.currency === 'RON' ? 'RON' : 'USD',
          descriptionRo: String(p.description ?? 'Descriere furnizată de FMP.'),
          currentPrice: price,
          previousClose: price - (typeof p.changes === 'number' ? p.changes : 0),
          marketCapBillions: typeof p.mktCap === 'number' ? p.mktCap / 1e9 : null,
          annualDividendPerShare: typeof p.lastDiv === 'number' ? p.lastDiv : null,
          source: 'Financial Modeling Prep',
        });
        return;
      }

      if (provider === 'alphavantage') {
        const upstream = await fetchWithTimeout(
          `https://www.alphavantage.co/query?function=OVERVIEW&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(apiKey)}`,
          { method: 'GET' },
          10_000,
          fetchFn,
        );
        if (!upstream.ok) {
          res.status(502).json({ error: `Alpha Vantage a returnat HTTP ${upstream.status}.` });
          return;
        }
        const data = (await upstream.json()) as Record<string, string>;
        if (data.Note || data.Information) {
          res.status(429).json({
            error: 'Limită de rată Alpha Vantage atinsă (25 cereri/zi pe planul gratuit).',
          });
          return;
        }
        if (!data.Symbol) {
          res.status(404).json({ error: `Simbolul ${symbol} nu a fost găsit în Alpha Vantage.` });
          return;
        }
        const numOrNull = (val?: string) => {
          if (!val || val === 'None' || val === '-') return null;
          const n = Number(val);
          return Number.isFinite(n) ? n : null;
        };
        res.json({
          ticker: data.Symbol,
          name: data.Name || data.Symbol,
          exchange: data.Exchange || 'indisponibil',
          sector: data.Sector || 'indisponibil',
          country: data.Country || 'indisponibil',
          currency: data.Currency === 'EUR' ? 'EUR' : data.Currency === 'RON' ? 'RON' : 'USD',
          descriptionRo: data.Description || 'Descriere din Alpha Vantage.',
          currentPrice: numOrNull(data['50DayMovingAverage']) ?? 0,
          previousClose: numOrNull(data['50DayMovingAverage']) ?? 0,
          marketCapBillions: numOrNull(data.MarketCapitalization)
            ? Number(data.MarketCapitalization) / 1e9
            : null,
          week52Low: numOrNull(data['52WeekLow']),
          week52High: numOrNull(data['52WeekHigh']),
          fundamentals: {
            pe: numOrNull(data.PERatio),
            pb: numOrNull(data.PriceToBookRatio),
            ps: numOrNull(data.PriceToSalesRatioTTM),
            peg: numOrNull(data.PEGRatio),
            evToEbitda: numOrNull(data.EVToEBITDA),
            roe: numOrNull(data.ReturnOnEquityTTM) !== null ? Number(data.ReturnOnEquityTTM) * 100 : null,
            roic: null,
            netMargin: numOrNull(data.ProfitMargin) !== null ? Number(data.ProfitMargin) * 100 : null,
            debtToEquity: null,
            freeCashFlow: null,
          },
          dividendPerShare: numOrNull(data.DividendPerShare),
          dividendYieldPercent:
            numOrNull(data.DividendYield) !== null ? Number(data.DividendYield) * 100 : null,
          nextExDate: data.ExDividendDate && data.ExDividendDate !== 'None' ? data.ExDividendDate : null,
          nextPayDate: data.DividendDate && data.DividendDate !== 'None' ? data.DividendDate : null,
          source: 'Alpha Vantage',
        });
        return;
      }

      const upstream = await fetchWithTimeout(
        `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`,
        { method: 'GET' },
        10_000,
        fetchFn,
      );
      if (upstream.status === 429) {
        res.status(429).json({
          error: 'Limita de rată Finnhub a fost atinsă (60 apeluri/minut).',
        });
        return;
      }
      if (!upstream.ok) {
        res.status(502).json({ error: `Finnhub a returnat HTTP ${upstream.status}.` });
        return;
      }
      const p = (await upstream.json()) as Record<string, unknown>;
      if (!p.ticker) {
        res.status(404).json({ error: `Simbolul ${symbol} nu a fost găsit pe Finnhub.` });
        return;
      }
      res.json({
        ticker: String(p.ticker),
        name: String(p.name ?? p.ticker),
        exchange: String(p.exchange ?? 'indisponibil'),
        sector: String(p.finnhubIndustry ?? 'indisponibil'),
        country: String(p.country ?? 'indisponibil'),
        currency: p.currency === 'EUR' ? 'EUR' : p.currency === 'RON' ? 'RON' : 'USD',
        descriptionRo: 'Profil furnizat prin Finnhub API.',
        marketCapBillions: typeof p.marketCapitalization === 'number' ? p.marketCapitalization / 1000 : null,
        source: 'Finnhub',
      });
    } catch {
      res.status(502).json({ error: `Nu s-a putut contacta furnizorul ${provider.toUpperCase()}.` });
    }
  });

  // Protecție globală pentru toate rutele /api/ai/* (autentificare obligatorie + rate limiting)
  app.use('/api/ai', requireAuth, enforceAiRateLimit);

  // Proxy securizat pentru furnizorii AI cu cheie proprie criptată pe server
  app.post('/api/ai/chat', async (req: AuthenticatedRequest, res) => {
    const validated = validateAiChatRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const { provider, model, systemInstruction, messages } = validated.data;
    const vaultProvider = provider === 'gemini_direct' ? 'gemini' : provider;
    const apiKey = secretVault.getDecryptedKey(vaultProvider, req.authUser!.ownerId);

    if (!apiKey) {
      res.status(400).json({
        error: `Cheia API pentru ${provider} nu este configurată în seiful criptat de pe server. Deschide „Setări furnizori AI” pentru a salva cheia criptată.`,
      });
      return;
    }

    try {
      if (provider === 'gemini_direct') {
        const contents = messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
        const upstream = await fetchWithTimeout(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents,
            }),
          },
          25_000,
          fetchFn,
        );
        const payload = (await upstream.json().catch(() => ({}))) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          error?: { message?: string };
        };
        if (!upstream.ok) {
          res.status(502).json({
            error: payload.error?.message || `Eroare Gemini API (HTTP ${upstream.status}).`,
          });
          return;
        }
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        if (!text) {
          res.status(502).json({ error: 'Gemini nu a returnat niciun răspuns.' });
          return;
        }
        res.json({ text, model });
        return;
      }

      if (provider === 'anthropic') {
        const upstream = await fetchWithTimeout(
          'https://api.anthropic.com/v1/messages',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model,
              max_tokens: 1200,
              system: systemInstruction,
              messages: messages.map((m) => ({ role: m.role, content: m.content })),
            }),
          },
          25_000,
          fetchFn,
        );
        const payload = (await upstream.json().catch(() => ({}))) as {
          content?: Array<{ type: string; text?: string }>;
          error?: { message?: string };
        };
        if (!upstream.ok) {
          res.status(502).json({
            error: payload.error?.message || `Eroare Anthropic API (HTTP ${upstream.status}).`,
          });
          return;
        }
        const text = payload.content?.find((c) => c.type === 'text')?.text ?? '';
        if (!text) {
          res.status(502).json({ error: 'Anthropic Claude nu a returnat niciun text.' });
          return;
        }
        res.json({ text, model });
        return;
      }

      const upstreamUrl =
        provider === 'grok'
          ? 'https://api.x.ai/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';

      const upstream = await fetchWithTimeout(
        upstreamUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemInstruction },
              ...messages.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        },
        25_000,
        fetchFn,
      );
      const payload = (await upstream.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };
      if (!upstream.ok) {
        res.status(502).json({
          error: payload.error?.message || `Eroare ${provider} (HTTP ${upstream.status}).`,
        });
        return;
      }
      const text = payload.choices?.[0]?.message?.content ?? '';
      if (!text) {
        res.status(502).json({ error: `${provider} nu a returnat niciun mesaj.` });
        return;
      }
      res.json({ text, model });
    } catch {
      res.status(502).json({ error: `Nu s-a putut contacta furnizorul AI (${provider}).` });
    }
  });

  // Endpoint server-side pentru Google Gemini (folosește cheia GEMINI_API_KEY a serverului)
  app.post('/api/ai/gemini', async (req: AuthenticatedRequest, res) => {
    const validated = validateGeminiServerRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const apiKey = resolveGeminiServerKey();
    if (!apiKey) {
      res.status(400).json({
        error:
          'Cheia GEMINI_API_KEY nu este configurată pe server. Poți introduce propria cheie criptată în Setări AI sau poți configura secretul în AI Studio.',
      });
      return;
    }

    const { messages, contents, systemInstruction, model, toolDeclarations } = validated.data;
    const selectedModel = model ?? 'gemini-4-hydrogen';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const formattedContents: Content[] = contents && contents.length > 0
        ? (contents as unknown as Content[])
        : (messages ?? []).map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content.slice(0, 12000) }],
          }));

      const toolsConfig =
        toolDeclarations && toolDeclarations.length > 0
          ? [{ functionDeclarations: toolDeclarations as unknown as FunctionDeclaration[] }]
          : undefined;

      const response = await ai.models.generateContent({
        model: selectedModel,
        contents: formattedContents,
        config: {
          systemInstruction,
          tools: toolsConfig,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const modelContent = response.candidates?.[0]?.content ?? null;
      const textParts = (modelContent?.parts ?? [])
        .filter((p) => typeof p.text === 'string' && p.text.length > 0)
        .map((p) => p.text as string);
      const text = textParts.join('\n').trim();
      const functionCalls = Array.isArray(response.functionCalls) ? response.functionCalls : [];

      if (!text && functionCalls.length === 0) {
        res.status(502).json({ error: 'Modelul Gemini nu a returnat niciun conținut.' });
        return;
      }

      res.json({
        text,
        functionCalls,
        modelContent,
        model: selectedModel,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Eroare necunoscută la apelul Gemini.';
      console.error('[InvestMind /api/ai/gemini] Eroare procesare cerere AI.');
      res.status(502).json({ error: `Eroare Gemini API: ${message}` });
    }
  });

  // Endpoint server-side pentru rezumarea și clasificarea știrilor pe companii
  app.post('/api/ai/summarize-news', async (req: AuthenticatedRequest, res) => {
    const validated = validateSummarizeNewsRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const apiKey = resolveGeminiServerKey();
    if (!apiKey) {
      res.json({ fallback: true });
      return;
    }

    const { safeTicker, companyName, title, summary, mode, items } = validated.data;
    const safeCompany = companyName && companyName.length > 0 ? companyName : safeTicker;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const promptText =
        mode === 'digest' && Array.isArray(items)
          ? `Ești analist financiar educativ pentru InvestMind. Rezumă obiectiv în limba română (maxim 3 propoziții clare, fără sfaturi directe de cumpărare/vânzare) următoarele știri despre ${safeTicker} (${safeCompany}) și clasifică sentimentul general STRICT ca unul dintre cuvintele: pozitiv, neutru, negativ.\n\nȘtiri:\n${items
              .slice(0, 5)
              .map(
                (n, i) =>
                  `${i + 1}. ${String(n.title ?? '').slice(0, 200)} — ${String(n.summary ?? '').slice(0, 400)}`,
              )
              .join('\n')}\n\nRăspunde strict în JSON valid: {"sentiment":"pozitiv|neutru|negativ","aiSummary":"...","aiKeyTakeaway":"..."}`
          : `Ești analist financiar educativ pentru InvestMind. Rezumă obiectiv în limba română (maxim 2 propoziții clare) această știre despre ${safeTicker} (${safeCompany}), oferă o concluzie practică de monitorizare (1 propoziție, fără recomandare de cumpărare) și clasifică sentimentul STRICT ca: pozitiv, neutru sau negativ.\n\nTitlu: ${String(title ?? '').slice(0, 240)}\nConținut: ${String(summary ?? '').slice(0, 800)}\n\nRăspunde strict în JSON valid: {"sentiment":"pozitiv|neutru|negativ","aiSummary":"...","aiKeyTakeaway":"..."}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText) as {
        sentiment?: string;
        aiSummary?: string;
        aiKeyTakeaway?: string;
      };
      const sentiment =
        parsed.sentiment === 'pozitiv' || parsed.sentiment === 'negativ'
          ? parsed.sentiment
          : 'neutru';

      res.json({
        fallback: false,
        sentiment,
        aiSummary: String(parsed.aiSummary ?? '').slice(0, 600),
        aiKeyTakeaway: String(parsed.aiKeyTakeaway ?? '').slice(0, 300),
      });
    } catch {
      res.json({ fallback: true });
    }
  });

  // Endpoint server-side pentru analiză aprofundată companie (rezumat conferință + analiză Bull vs. Bear)
  app.post('/api/ai/company-insights', async (req: AuthenticatedRequest, res) => {
    const validated = validateCompanyInsightsRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const apiKey = resolveGeminiServerKey();
    if (!apiKey) {
      res.status(400).json({
        error:
          'Cheia GEMINI_API_KEY nu este configurată pe server. Se poate folosi doar sinteza deterministă locală.',
      });
      return;
    }

    const { mode, safeTicker, companyName, contextSummary } = validated.data;
    const safeCompany = companyName && companyName.length > 0 ? companyName : safeTicker;
    const safeContext = (contextSummary ?? '').trim();

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      if (mode === 'transcript') {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Analizează și sintetizează în limba română, strict educativ (fără recomandări de cumpărare sau vânzare și fără promisiuni de randament), datele ultimului raport/conferință de rezultate pentru ${safeTicker} (${safeCompany}):\n\n${safeContext}\n\nSepară clar faptele măsurabile de interpretările privind tonul conducerii.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                keyHighlights: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '3-4 puncte cheie factuale din conferință sau raport.',
                },
                risks: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2-3 riscuri și constrângeri menționate de conducere.',
                },
                managementTone: {
                  type: Type.STRING,
                  description: 'Un singur cuvânt din: Constructiv, Prudent, Neutru, Defensiv.',
                },
                toneJustificationRo: {
                  type: Type.STRING,
                  description: 'Explicație scurtă în 1-2 propoziții despre tonul conducerii.',
                },
                factsVsOpinionsNoteRo: {
                  type: Type.STRING,
                  description: 'Delimitează clar faptele raportate față de interpretări.',
                },
              },
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          keyHighlights?: string[];
          risks?: string[];
          managementTone?: string;
          toneJustificationRo?: string;
          factsVsOpinionsNoteRo?: string;
        };
        res.json({
          mode: 'transcript',
          keyHighlights: Array.isArray(parsed.keyHighlights) ? parsed.keyHighlights.slice(0, 5) : [],
          risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 4) : [],
          managementTone: String(parsed.managementTone || 'Neutru').slice(0, 40),
          toneJustificationRo: String(parsed.toneJustificationRo || '').slice(0, 400),
          factsVsOpinionsNoteRo: String(parsed.factsVsOpinionsNoteRo || '').slice(0, 400),
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Realizează o analiză echilibrată "Bull vs. Bear" (argumente pro și contra) în limba română pentru ${safeTicker} (${safeCompany}) pe baza acestor date reale:\n\n${safeContext}\n\nReguli stricte: NU da recomandări de cumpărare sau vânzare, NU promite randamente, indică ce informații lipsesc sau ar invalida scenariul pozitiv.`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bullArguments: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3-4 argumente constructive susținute de cifre.',
              },
              bearArguments: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3-4 argumente critice / riscuri concrete (avocatul diavolului).',
              },
              missingOrInvalidatingFactors: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-3 date care lipsesc sau factori care pot invalida teza.',
              },
              educationalDisclaimerRo: {
                type: Type.STRING,
                description: 'Avertisment scurt că analiza este educativă și nu reprezintă recomandare.',
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        bullArguments?: string[];
        bearArguments?: string[];
        missingOrInvalidatingFactors?: string[];
        educationalDisclaimerRo?: string;
      };
      res.json({
        mode: 'bull_bear',
        bullArguments: Array.isArray(parsed.bullArguments) ? parsed.bullArguments.slice(0, 5) : [],
        bearArguments: Array.isArray(parsed.bearArguments) ? parsed.bearArguments.slice(0, 5) : [],
        missingOrInvalidatingFactors: Array.isArray(parsed.missingOrInvalidatingFactors)
          ? parsed.missingOrInvalidatingFactors.slice(0, 4)
          : [],
        educationalDisclaimerRo: String(parsed.educationalDisclaimerRo || '').slice(0, 350),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Eroare la apelul Gemini API.';
      console.error('[InvestMind /api/ai/company-insights] Eroare procesare analiză.');
      res.status(502).json({ error: `Eroare Gemini API: ${msg}` });
    }
  });

  // Proxy public cu cache (15 min) pentru date macro oficiale publice (BNR, FRED CSV, BCE, Eurostat)
  let serverMacroCache: {
    expiresAt: number;
    payload: Record<string, unknown>;
  } | null = null;

  app.get('/api/macro/snapshot', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && serverMacroCache && Date.now() < serverMacroCache.expiresAt) {
      res.json(serverMacroCache.payload);
      return;
    }

    const overrides: Array<{
      id: string;
      latestValue: number;
      publishedAt: string;
      source?: string;
    }> = [];
    const todayIso = new Date().toISOString().slice(0, 10);

    let bnrOk = false;
    let bnrDate = todayIso;
    let fredOk = false;
    let fredDate = todayIso;
    let bceOk = false;
    let bceDate = todayIso;

    const fetchBnrTask = (async () => {
      try {
        const bnrRes = await fetchWithTimeout(
          'https://www.bnr.ro/nbrfxrates.xml',
          { method: 'GET', headers: { Accept: 'application/xml, text/xml' } },
          4000,
          fetchFn,
        );
        if (!bnrRes.ok) return;
        const xml = await bnrRes.text();
        const dateMatch = xml.match(/<PublishingDate>(\d{4}-\d{2}-\d{2})<\/PublishingDate>/);
        const eurMatch = xml.match(/<Rate currency="EUR"[^>]*>([0-9.]+)<\/Rate>/);
        const usdMatch = xml.match(/<Rate currency="USD"[^>]*>([0-9.]+)<\/Rate>/);
        if (dateMatch?.[1]) bnrDate = dateMatch[1];
        if (eurMatch?.[1]) {
          const val = Number(eurMatch[1]);
          if (Number.isFinite(val) && val > 2 && val < 10) {
            overrides.push({ id: 'fx_eur_ron', latestValue: val, publishedAt: bnrDate, source: 'BNR (live XML)' });
            bnrOk = true;
          }
        }
        if (usdMatch?.[1]) {
          const val = Number(usdMatch[1]);
          if (Number.isFinite(val) && val > 2 && val < 10) {
            overrides.push({ id: 'fx_usd_ron', latestValue: val, publishedAt: bnrDate, source: 'BNR (live XML)' });
            bnrOk = true;
          }
        }
      } catch {
        // Fallback la datele de referință BNR
      }
    })();

    const fredSeries: Array<{ id: string; code: string }> = [
      { id: 'us_2y', code: 'DGS2' },
      { id: 'us_10y', code: 'DGS10' },
      { id: 'vix', code: 'VIXCLS' },
      { id: 'oil_brent', code: 'DCOILBRENTEU' },
      { id: 'fed_rate', code: 'FEDFUNDS' },
    ];
    const fetchFredTask = Promise.all(
      fredSeries.map(async (s) => {
        try {
          const fredRes = await fetchWithTimeout(
            `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(s.code)}`,
            { method: 'GET' },
            4000,
            fetchFn,
          );
          if (!fredRes.ok) return;
          const csvText = await fredRes.text();
          const lines = csvText.trim().split(/\r?\n/);
          for (let i = lines.length - 1; i >= 1; i -= 1) {
            const [d, rawVal] = lines[i].split(',');
            if (!d || !rawVal || rawVal === '.') continue;
            const num = Number(rawVal);
            if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(num)) {
              overrides.push({
                id: s.id,
                latestValue: num,
                publishedAt: d,
                source: 'FRED (Fed St. Louis · live)',
              });
              fredOk = true;
              if (d > fredDate || fredDate === todayIso) fredDate = d;
              break;
            }
          }
        } catch {
          // Fallback la referință
        }
      }),
    );

    const fetchBceTask = (async () => {
      try {
        const bceRes = await fetchWithTimeout(
          'https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.DFR.LEV?lastNObservations=1&format=csvdata',
          { method: 'GET' },
          4000,
          fetchFn,
        );
        if (!bceRes.ok) return;
        const csv = await bceRes.text();
        const lines = csv.trim().split(/\r?\n/);
        if (lines.length >= 2) {
          const headers = lines[0].split(',');
          const vals = lines[lines.length - 1].split(',');
          const timeIdx = headers.indexOf('TIME_PERIOD');
          const obsIdx = headers.indexOf('OBS_VALUE');
          if (timeIdx >= 0 && obsIdx >= 0) {
            const d = vals[timeIdx]?.trim();
            const num = Number(vals[obsIdx]);
            if (d && Number.isFinite(num)) {
              bceDate = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayIso;
              overrides.push({
                id: 'ecb_rate',
                latestValue: num,
                publishedAt: bceDate,
                source: 'BCE Data Portal (live)',
              });
              bceOk = true;
            }
          }
        }
      } catch {
        // Fallback la referință
      }
    })();

    await Promise.all([fetchBnrTask, fetchFredTask, fetchBceTask]);

    const payload = {
      fetchedAt: new Date().toISOString(),
      overrides,
      sourceStatuses: [
        {
          sourceId: 'FRED',
          name: 'FRED (Federal Reserve Bank of St. Louis)',
          status: fredOk ? 'live' : 'referinta',
          lastDate: fredOk ? fredDate : '2026-12-01',
          note: fredOk
            ? 'Actualizat live din fluxul public FRED CSV (dobânzi, VIX, petrol).'
            : 'Fluxul extern indisponibil temporar — se folosesc seriile de referință calibrate FRED.',
        },
        {
          sourceId: 'BCE',
          name: 'BCE Data Portal (European Central Bank)',
          status: bceOk ? 'live' : 'referinta',
          lastDate: bceOk ? bceDate : '2026-11-28',
          note: bceOk
            ? 'Actualizat live din BCE SDMX Data API.'
            : 'Se folosesc seriile de referință calibrate BCE Data Portal.',
        },
        {
          sourceId: 'Eurostat',
          name: 'Eurostat (Comisia Europeană)',
          status: 'referinta',
          lastDate: '2026-11-29',
          note: 'Serii armonizate HICP, șomaj și vânzări UE (referință calibrată).',
        },
        {
          sourceId: 'BNR',
          name: 'Banca Națională a României (BNR)',
          status: bnrOk ? 'live' : 'referinta',
          lastDate: bnrOk ? bnrDate : '2026-12-02',
          note: bnrOk
            ? 'Cursuri EUR/RON și USD/RON actualizate live din XML oficial BNR.'
            : 'Se folosesc seriile de referință calibrate BNR.',
        },
        {
          sourceId: 'INS',
          name: 'Institutul Național de Statistică (INS România)',
          status: 'referinta',
          lastDate: '2026-11-18',
          note: 'IPC anual, PIB real și dinamica salariilor (referință calibrată INS).',
        },
      ],
    };

    serverMacroCache = {
      expiresAt: Date.now() + 15 * 60 * 1000,
      payload,
    };
    res.json(payload);
  });

  return { app, authService, secretVault };
}

function maybeStartPythonBackend(tokenFilePath: string): ChildProcess | null {
  if (process.env.PYTHON_BACKEND_URL) {
    return null;
  }
  const backendDir = path.resolve(__dirname, 'backend');
  const uvicornPath = path.join(backendDir, '.venv', 'bin', 'uvicorn');
  if (!fs.existsSync(uvicornPath)) {
    return null;
  }
  const child = spawn(
    uvicornPath,
    ['app.main:app', '--host', '127.0.0.1', '--port', '8000'],
    {
      cwd: backendDir,
      env: {
        ...process.env,
        INVESTMIND_AUTH_TOKEN_FILE: tokenFilePath,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    },
  );
  child.stdout?.on('data', (chunk) => {
    process.stdout.write(`[Python FastAPI] ${chunk.toString()}`);
  });
  child.stderr?.on('data', (chunk) => {
    process.stderr.write(`[Python FastAPI] ${chunk.toString()}`);
  });
  return child;
}

async function startServer() {
  const { app, authService } = createExpressApp();
  const pythonChild = maybeStartPythonBackend(authService.tokenFilePath);
  const stopPython = () => {
    if (pythonChild && !pythonChild.killed) {
      pythonChild.kill('SIGTERM');
    }
  };
  process.on('exit', stopPython);
  process.on('SIGINT', () => {
    stopPython();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    stopPython();
    process.exit(0);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[InvestMind] Server pornit pe http://0.0.0.0:${PORT} (autentificare locală/Firebase activă)`,
    );
  });
}

const isEntrypoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isEntrypoint && process.env.INVESTMIND_DISABLE_AUTO_START !== '1') {
  startServer().catch((err) => {
    console.error('[InvestMind] Eroare fatală la pornirea serverului:', err);
    process.exit(1);
  });
}
