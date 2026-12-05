/**
 * Teste automate de securitate și backup/restaurare completă JSON:
 * - Seif server-side criptat AES-256-GCM (nu stochează în clar, mascarea cheii, cheie master invalidă)
 * - Validare strictă server-side pentru rutele Express (chei, tickere, AI chat, proxy Python)
 * - Sanitizare URL-uri externe și restricționare endpoint AI local la localhost/LAN
 * - Export & restaurare completă JSON cu respingerea payload-urilor corupte sau periculoase
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { ServerSecretVault } from '../server/secretVault';
import {
  hasUnsafePrototypeKeys,
  validateAiChatRequest,
  validateApiKeyInput,
  validateMarketProxyProvider,
  validateSafePySuffix,
  validateTickerSymbol,
  validateVaultProvider,
} from '../server/validation';
import { parseAndValidateBackupJson, serializeFullBackupJson } from './backupExport';
import { DEFAULT_DIVIDEND_TAX_CONFIG } from './dividendCalc';
import { sanitizeExternalHttpUrl, validateLocalAiEndpointUrl } from './urlSanitizer';

const tempDirs: string[] = [];

function makeTempVaultDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'investmind-vault-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('ServerSecretVault — criptare AES-256-GCM și izolare secrete', () => {
  it('criptează cheia pe disc fără plaintext, maschează previzualizarea și decriptează cu cheia corectă', () => {
    const dir = makeTempVaultDir();
    const vault = new ServerSecretVault({
      vaultDir: dir,
      masterSecret: 'test-master-secret-32-chars-minimum',
    });

    const sampleSecret = 'sk-live-super-secret-token-9876';
    const status = vault.saveKey('openai', sampleSecret);
    assert.equal(status.configured, true);
    assert.equal(status.provider, 'openai');
    assert.equal(status.maskedPreview, 'sk-l...9876');

    // Fișierul de pe disc NU trebuie să conțină cheia în clar
    const rawDisk = fs.readFileSync(path.join(dir, 'investmind-keys.vault.json'), 'utf8');
    assert.equal(rawDisk.includes(sampleSecret), false);

    // Decriptare cu aceeași cheie master
    const decrypted = vault.getDecryptedKey('openai');
    assert.equal(decrypted, sampleSecret);

    // Altă cheie master nu poate decripta (GCM tag verification eșuează curat)
    const wrongVault = new ServerSecretVault({
      vaultDir: dir,
      masterSecret: 'completely-different-master-secret',
    });
    assert.equal(wrongVault.getDecryptedKey('openai'), null);

    // Ștergerea elimină intrarea din seif
    assert.equal(vault.deleteKey('openai'), true);
    assert.equal(vault.getDecryptedKey('openai'), null);
  });

  it('respinge cheile prea scurte la salvare', () => {
    const dir = makeTempVaultDir();
    const vault = new ServerSecretVault({ vaultDir: dir, masterSecret: 'master-test-123456' });
    assert.throws(() => vault.saveKey('fmp', 'short'), /minim 8 caractere/i);
  });

  it('izolează strict cheile API între utilizatori diferiți (User A vs User B)', () => {
    const dir = makeTempVaultDir();
    const vault = new ServerSecretVault({
      vaultDir: dir,
      masterSecret: 'test-master-secret-32-chars-minimum',
    });

    vault.saveKey('openai', 'sk-user-a-secret-111111', 'user-a');
    vault.saveKey('openai', 'sk-user-b-secret-222222', 'user-b');

    assert.equal(vault.getDecryptedKey('openai', 'user-a'), 'sk-user-a-secret-111111');
    assert.equal(vault.getDecryptedKey('openai', 'user-b'), 'sk-user-b-secret-222222');
    assert.equal(vault.getDecryptedKey('openai', 'default'), null);

    // Ștergerea cheii lui User A nu afectează User B
    assert.equal(vault.deleteKey('openai', 'user-a'), true);
    assert.equal(vault.getDecryptedKey('openai', 'user-a'), null);
    assert.equal(vault.getDecryptedKey('openai', 'user-b'), 'sk-user-b-secret-222222');
  });
});

describe('Validare strictă a datelor de intrare (server & sanitizare URL)', () => {
  it('detectează cheile de poluare prototip și validează tipurile parametrilor', () => {
    const polluted = JSON.parse('{"ticker":"AAPL","__proto__":{"admin":true}}') as unknown;
    assert.equal(hasUnsafePrototypeKeys(polluted), true);
    assert.equal(hasUnsafePrototypeKeys({ ticker: 'AAPL', nested: { ok: true } }), false);

    assert.equal(validateVaultProvider('OpenAI'), 'openai');
    assert.equal(validateVaultProvider('evil_provider'), null);

    assert.equal(validateMarketProxyProvider('fmp'), 'fmp');
    assert.equal(validateMarketProxyProvider('yfinance_fastapi'), null);

    assert.equal(validateTickerSymbol('  tlv.ro  '), 'TLV.RO');
    assert.equal(validateTickerSymbol('../../etc/passwd'), null);
    assert.equal(validateTickerSymbol('<script>'), null);

    assert.equal(validateApiKeyInput('abc').ok, false);
    assert.equal(validateApiKeyInput('secret\nkey-12345').ok, false);
    assert.equal(validateApiKeyInput('valid-api-key-123456').ok, true);

    assert.equal(validateSafePySuffix('/profile/AAPL'), '/profile/AAPL');
    assert.equal(validateSafePySuffix('/../etc/passwd'), null);
    assert.equal(validateSafePySuffix('//evil.example.com/hook'), null);
  });

  it('validează strict payload-ul pentru proxy-ul AI chat', () => {
    const okRes = validateAiChatRequest({
      provider: 'openai',
      model: 'gpt-4o-mini',
      systemInstruction: 'Analizează portofoliul.',
      messages: [{ role: 'user', content: 'Explică P/E pe scurt.' }],
    });
    assert.equal(okRes.ok, true);

    const badProvider = validateAiChatRequest({
      provider: 'unknown',
      messages: [{ role: 'user', content: 'Salut' }],
    });
    assert.equal(badProvider.ok, false);

    const emptyMsgs = validateAiChatRequest({
      provider: 'anthropic',
      messages: [],
    });
    assert.equal(emptyMsgs.ok, false);
  });

  it('blochează schemele periculoase de URL și restricționează AI local la localhost/rețea locală', () => {
    assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeExternalHttpUrl('data:text/html,<script>'), null);
    assert.equal(sanitizeExternalHttpUrl('https://user:pass@example.com/news'), null);
    assert.equal(
      sanitizeExternalHttpUrl('https://www.reuters.com/markets/us/apple'),
      'https://www.reuters.com/markets/us/apple',
    );

    assert.equal(validateLocalAiEndpointUrl('http://localhost:11434/v1/').ok, true);
    assert.equal(validateLocalAiEndpointUrl('http://127.0.0.1:1234/v1').ok, true);
    assert.equal(validateLocalAiEndpointUrl('http://192.168.1.40:8080/v1').ok, true);
    assert.equal(validateLocalAiEndpointUrl('https://api.openai.com/v1').ok, false);
    assert.equal(validateLocalAiEndpointUrl('http://169.254.169.254/latest/meta-data').ok, false);
  });
});

describe('Export și restaurare completă JSON cu validare strictă', () => {
  it('efectuează round-trip complet fără chei API și validează toate colecțiile', () => {
    const json = serializeFullBackupJson({
      transactions: [
        {
          id: 'tx-1',
          ticker: 'AAPL',
          type: 'BUY',
          quantity: 12,
          price: 210.5,
          date: '2026-01-15',
          commission: 1.5,
          currency: 'USD',
          notes: 'Achiziție test',
        },
      ],
      displayCurrency: 'RON',
      priceAlerts: [
        {
          id: 'al-1',
          ticker: 'AAPL',
          condition: 'ABOVE',
          targetPrice: 250,
          currency: 'USD',
          active: true,
          createdAt: '2026-01-20T10:00:00Z',
        },
      ],
      decisionJournals: {
        'tx-1': {
          transactionId: 'tx-1',
          reason: 'Flux de numerar puternic',
          targetPrice: 250,
          targetCurrency: 'USD',
          risks: 'Evaluare ridicată',
          emotion: 'calm_analitic',
          updatedAt: '2026-01-15T12:00:00Z',
        },
      },
      watchlist: [
        {
          id: 'w-1',
          ticker: 'MSFT',
          targetPrice: 400,
          targetCurrency: 'USD',
          notes: 'Urmăresc cloud',
          createdAt: '2026-01-10T09:00:00Z',
          updatedAt: '2026-01-10T09:00:00Z',
        },
      ],
      investmentTheses: [],
      checklistConfirmations: { AAPL: { moat: true } },
      concentrationThresholds: {
        maxCompanyPercent: 20,
        maxSectorPercent: 35,
        maxCountryPercent: 60,
      },
      rebalanceTargets: { AAPL: 100 },
      dividendTaxConfig: DEFAULT_DIVIDEND_TAX_CONFIG,
      completedLessons: ['ce-este-o-actiune'],
    });

    assert.equal(json.includes('apiKey'), false);

    const parsed = parseAndValidateBackupJson(json);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.displayCurrency, 'RON');
      assert.equal(parsed.data.transactions.length, 1);
      assert.equal(parsed.data.transactions[0].ticker, 'AAPL');
      assert.equal(parsed.data.priceAlerts.length, 1);
      assert.equal(parsed.data.watchlist[0].ticker, 'MSFT');
      assert.equal(parsed.data.concentrationThresholds.maxCompanyPercent, 20);
      assert.deepEqual(parsed.data.completedLessons, ['ce-este-o-actiune']);
    }
  });

  it('respinge JSON cu poluare de prototip, format greșit sau valori financiare invalide', () => {
    const pollutedRes = parseAndValidateBackupJson(
      '{"format":"investmind-backup","version":1,"__proto__":{"pwn":true},"data":{}}',
    );
    assert.equal(pollutedRes.ok, false);

    const wrongFormat = parseAndValidateBackupJson('{"format":"other","version":1,"data":{}}');
    assert.equal(wrongFormat.ok, false);

    const negativeQty = parseAndValidateBackupJson(
      JSON.stringify({
        format: 'investmind-backup',
        version: 1,
        data: {
          transactions: [
            {
              id: 'bad-1',
              ticker: 'AAPL',
              type: 'BUY',
              quantity: -5,
              price: 100,
              date: '2026-01-01',
              commission: 0,
              currency: 'USD',
            },
          ],
        },
      }),
    );
    assert.equal(negativeQty.ok, false);
  });
});
