/**
 * Teste automate de integrare pentru securitatea serverului Express (Faza 1):
 * - Cerere fără token sau cu token greșit -> 401 pe toate rutele protejate (/api/security/keys, /api/ai/*, /api/py/*)
 * - Token local auto-generat în data/ cu permisiuni 0o600
 * - Izolare strictă între utilizatorul A și utilizatorul B (Firebase mock verifier + chei proprii)
 * - Proxy /api/py elimină owner_id client-side și transmite token delegat semnat cu identitatea din token
 * - Rate limiting pe /api/ai/* (429 după depășirea pragului)
 * - CORS strict (fără wildcard '*', 403 pe origini nepermise) și antet Content-Security-Policy
 * - Validare strictă Zod (.strict()) și absența cheilor API din răspunsuri și loguri
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createExpressApp } from '../../server';

const tempDirs: string[] = [];
const openServers: http.Server[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'investmind-sec-route-'));
  tempDirs.push(dir);
  return dir;
}

async function startTestServer(options: Parameters<typeof createExpressApp>[0] = {}) {
  const { app, authService, secretVault } = createExpressApp({
    productionMode: true,
    ...options,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  openServers.push(server);
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    authService,
    secretVault,
    server,
  };
}

afterEach(async () => {
  while (openServers.length > 0) {
    const srv = openServers.pop();
    if (srv) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Securitate Express — Faza 1', () => {
  it('generează token local cu permisiuni 0600 și respinge cu 401 cererile neautentificate', async () => {
    const dir = makeTempDir();
    const { baseUrl, authService } = await startTestServer({
      dataDir: dir,
      geminiApiKey: 'AIzaTestServerKeyForAuthCheck123456',
    });

    assert.equal(fs.existsSync(authService.tokenFilePath), true);
    const stat = fs.statSync(authService.tokenFilePath);
    assert.equal(stat.mode & 0o777, 0o600);

    // Healthcheck public nu expune secrete
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthText = await healthRes.text();
    assert.equal(healthText.includes('AIzaTestServerKeyForAuthCheck123456'), false);

    // Rute protejate fără token -> 401
    const protectedRequests: Array<[string, RequestInit]> = [
      ['/api/auth/session', { method: 'GET' }],
      ['/api/security/keys', { method: 'GET' }],
      ['/api/security/keys/openai', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: 'sk-test-1234567890' }) }],
      ['/api/ai/gemini', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'Salut' }] }) }],
      ['/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'openai', messages: [{ role: 'user', content: 'Salut' }] }) }],
      ['/api/ai/summarize-news', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticker: 'AAPL', title: 'Știre' }) }],
      ['/api/ai/company-insights', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'bull_bear', ticker: 'AAPL' }) }],
      ['/api/py/portfolio', { method: 'GET' }],
      ['/api/market/fmp/profile/AAPL', { method: 'GET' }],
    ];

    for (const [route, init] of protectedRequests) {
      const res = await fetch(`${baseUrl}${route}`, init);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${route}, got ${res.status}`);
    }

    // Token greșit -> 401
    const badTokenRes = await fetch(`${baseUrl}/api/security/keys`, {
      headers: { Authorization: 'Bearer token-gresit-invalid' },
    });
    assert.equal(badTokenRes.status, 401);

    // Token local valid -> 200
    const localToken = authService.getLocalToken();
    const okRes = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Authorization: `Bearer ${localToken}` },
    });
    assert.equal(okRes.status, 200);
    const sessionBody = (await okRes.json()) as { authenticated: boolean; mode: string; ownerId: string };
    assert.equal(sessionBody.authenticated, true);
    assert.equal(sessionBody.mode, 'local');
    assert.equal(sessionBody.ownerId, 'default');
  });

  it('izolează strict datele și cheile între Utilizatorul A și Utilizatorul B și nu expune chei API', async () => {
    const dir = makeTempDir();
    const capturedLogs: string[] = [];
    const origConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      capturedLogs.push(args.map(String).join(' '));
    };

    const capturedUpstream: Array<{ url: string; authHeader: string | null; body: string | null }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('http://127.0.0.1:18999')) {
        const headers = new Headers(init?.headers);
        capturedUpstream.push({
          url,
          authHeader: headers.get('Authorization'),
          body: typeof init?.body === 'string' ? init.body : null,
        });
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    try {
      const { baseUrl } = await startTestServer({
        dataDir: dir,
        pythonBackendUrl: 'http://127.0.0.1:18999',
        fetchImpl: mockFetch,
        verifyFirebaseToken: async (token) => {
          if (token === 'fb-token-user-a') return { uid: 'uid-user-a', email: 'a@example.com' };
          if (token === 'fb-token-user-b') return { uid: 'uid-user-b', email: 'b@example.com' };
          throw new Error('Token invalid');
        },
      });

      const secretKeyA = 'sk-user-a-super-secret-value-9999';

      // Utilizatorul A salvează o cheie OpenAI în seif
      const putA = await fetch(`${baseUrl}/api/security/keys/openai`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer fb-token-user-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ apiKey: secretKeyA }),
      });
      assert.equal(putA.status, 200);
      const putAText = await putA.text();
      assert.equal(putAText.includes(secretKeyA), false);

      // Utilizatorul B listează cheile -> NU vede cheia lui A
      const listB = await fetch(`${baseUrl}/api/security/keys`, {
        headers: { Authorization: 'Bearer fb-token-user-b' },
      });
      assert.equal(listB.status, 200);
      const statusesB = (await listB.json()) as Array<{ provider: string; configured: boolean }>;
      assert.equal(statusesB.find((s) => s.provider === 'openai')?.configured, false);

      // Utilizatorul B încearcă să apeleze /api/ai/chat cu OpenAI -> respins (nu are cheie configurată)
      const chatB = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer fb-token-user-b',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          provider: 'openai',
          messages: [{ role: 'user', content: 'Salut' }],
        }),
      });
      assert.equal(chatB.status, 400);

      // Proxy-ul /api/py elimină owner_id client-side și trimite token delegat semnat cu uid-ul lui B
      const pyRes = await fetch(`${baseUrl}/api/py/portfolio?owner_id=uid-user-a`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer fb-token-user-b',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          owner_id: 'uid-user-a',
          ticker: 'AAPL',
          type: 'BUY',
          quantity: 1,
          price: 100,
          date: '2026-12-01',
        }),
      });
      assert.equal(pyRes.status, 200);
      assert.equal(capturedUpstream.length, 1);
      assert.equal(capturedUpstream[0].url.includes('owner_id'), false);
      assert.equal(JSON.parse(capturedUpstream[0].body || '{}').owner_id, undefined);
      assert.ok(capturedUpstream[0].authHeader?.startsWith('Bearer im1.'));

      // Nicio cheie API nu a fost logată
      assert.equal(capturedLogs.join('\n').includes(secretKeyA), false);
    } finally {
      console.error = origConsoleError;
    }
  });

  it('aplică rate limit pe /api/ai/*, CORS strict fără wildcard, CSP și validare Zod .strict()', async () => {
    const dir = makeTempDir();
    const { baseUrl, authService } = await startTestServer({
      dataDir: dir,
      allowedOrigins: 'https://app.investmind.ro',
      aiRateLimitPerMinute: 3,
      geminiApiKey: '',
    });
    const token = authService.getLocalToken();

    // 1. CORS strict respinge origini nepermise (403) și nu emite '*'
    const badCorsRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(badCorsRes.status, 403);
    assert.equal(badCorsRes.headers.get('access-control-allow-origin'), null);

    // Origine permisă primește exact originea cerută + antet CSP
    const goodCorsRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://app.investmind.ro' },
    });
    assert.equal(goodCorsRes.status, 200);
    assert.equal(goodCorsRes.headers.get('access-control-allow-origin'), 'https://app.investmind.ro');
    const csp = goodCorsRes.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("object-src 'none'"));

    // 2. Validare Zod .strict() respinge câmpuri necunoscute
    const extraFieldKey = await fetch(`${baseUrl}/api/security/keys/openai`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        apiKey: 'sk-valid-key-123456',
        unexpectedAdminFlag: true,
      }),
    });
    assert.equal(extraFieldKey.status, 400);

    const extraFieldAi = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        provider: 'openai',
        messages: [{ role: 'user', content: 'Salut' }],
        owner_id: 'attacker',
      }),
    });
    assert.equal(extraFieldAi.status, 400);

    // 3. Rate limit pe /api/ai/* (limita configurată la 2 cereri/min)
    const ai1 = await fetch(`${baseUrl}/api/ai/gemini`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Test 1' }] }),
    });
    const ai2 = await fetch(`${baseUrl}/api/ai/gemini`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Test 2' }] }),
    });
    const ai3 = await fetch(`${baseUrl}/api/ai/gemini`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Test 3' }] }),
    });

    assert.notEqual(ai1.status, 429);
    assert.notEqual(ai2.status, 429);
    assert.equal(ai3.status, 429);
    assert.ok(ai3.headers.get('retry-after'));
  });
});
