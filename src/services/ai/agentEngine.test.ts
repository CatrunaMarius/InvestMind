import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASELINE_ECONOMIC_CALENDAR,
  BASELINE_MACRO_INDICATORS,
  MACRO_BASELINE_SOURCE_STATUSES,
} from '../../data/macroBaseline';
import { MOCK_COMPANIES } from '../../data/mockCompanies';
import { SEED_TRANSACTIONS } from '../../data/seedPortfolio';
import { calculatePortfolioSummary } from '../../utils/portfolioCalc';
import { SEED_INVESTMENT_THESES } from '../storage/localStorageRepo';
import { sanitizeAndEnforceAgentGuardrails } from './agentGuardrails';
import { buildDeterministicMacroAnalysis, parseReactToolCall, runAgentTurn } from './agentEngine';
import {
  buildPreBuyChecklist,
  buildWeeklySummaryContext,
  evaluateThesisAgainstCurrentData,
  executeAgentTool,
} from './agentTools';
import {
  chunkText,
  compactToolPayload,
  estimateTokens,
  summarizeConversationHistory,
} from './contextCompressor';
import type { AiContextSnapshot, AiSettings, IAiProviderAdapter } from './types';

function createTestSnapshot(): AiContextSnapshot {
  const portfolio = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  return {
    portfolio,
    activeCompany: MOCK_COMPANIES.AAPL,
    companiesByTicker: MOCK_COMPANIES,
    transactions: SEED_TRANSACTIONS,
    theses: SEED_INVESTMENT_THESES,
    thresholds: {
      maxCompanyPercent: 25,
      maxSectorPercent: 35,
      maxCountryPercent: 60,
    },
    macroSnapshot: {
      providerId: 'reference',
      providerLabel: 'Date calibrate oficial (FRED · BCE · Eurostat · BNR · INS)',
      fetchedAt: '2026-12-03T10:30:00Z',
      fromCache: false,
      sourceStatuses: MACRO_BASELINE_SOURCE_STATUSES,
      indicators: BASELINE_MACRO_INDICATORS,
      calendar: BASELINE_ECONOMIC_CALENDAR,
    },
  };
}

const LOCAL_SETTINGS: AiSettings = {
  activeProvider: 'local_openai',
  models: {
    gemini_server: 'gemini-4-hydrogen',
    gemini_direct: 'gemini-4-hydrogen',
    anthropic: 'claude-sonnet-4-20250514',
    openai: 'gpt-4o-mini',
    grok: 'grok-3-mini',
    local_openai: 'llama3.1:8b',
  },
  localBaseUrl: 'http://localhost:11434/v1',
  localCompactMode: true,
  localMaxContextChars: 2400,
};

test('executeAgentTool execută toate uneltele principale și raportează corect datele lipsă', async () => {
  const snapshot = createTestSnapshot();

  const port = await executeAgentTool('read_portfolio', { includeTransactions: true }, snapshot, 1);
  assert.equal(port.trace.status, 'ok');
  assert.match(port.payloadText, /PORTOFOLIU \(USD\)/);

  const comp = await executeAgentTool('get_company_data', { query: 'MSFT' }, snapshot, 2);
  assert.equal(comp.trace.status, 'ok');
  assert.match(comp.payloadText, /Microsoft/i);

  const missingComp = await executeAgentTool('get_company_data', { query: 'INVALID999' }, snapshot, 3);
  assert.equal(missingComp.trace.status, 'missing_data');
  assert.match(missingComp.payloadText, /Nu am găsit|Nu știu|nu există/i);

  const compared = await executeAgentTool(
    'compare_companies',
    { tickers: ['AAPL', 'MSFT'] },
    snapshot,
    4,
  );
  assert.equal(compared.trace.status, 'ok');
  assert.match(compared.payloadText, /AAPL vs MSFT/);

  const riskMetrics = await executeAgentTool(
    'calculate_metrics',
    { metricType: 'portfolio_risk' },
    snapshot,
    5,
  );
  assert.equal(riskMetrics.trace.status, 'ok');
  assert.match(riskMetrics.payloadText, /Sharpe/);

  const netDiv = await executeAgentTool(
    'calculate_metrics',
    { metricType: 'dividend_net_summary' },
    snapshot,
    6,
  );
  assert.equal(netDiv.trace.status, 'ok');
  assert.match(netDiv.payloadText, /Net\/an/);

  const news = await executeAgentTool('read_news', { ticker: 'AAPL' }, snapshot, 7);
  assert.equal(news.trace.status, 'ok');
  assert.match(news.payloadText, /ȘTIRI AAPL/);

  const lessons = await executeAgentTool('search_lessons', { query: 'ROIC' }, snapshot, 8);
  assert.equal(lessons.trace.status, 'ok');
  assert.match(lessons.payloadText, /ROIC/);

  const thesis = await executeAgentTool('check_investment_thesis', { ticker: 'MSFT' }, snapshot, 9);
  assert.equal(thesis.trace.status, 'ok');
  assert.match(thesis.payloadText, /TEZĂ MSFT/);

  const macro = await executeAgentTool('read_macro_context', { includeScenarios: true }, snapshot, 10);
  assert.equal(macro.trace.status, 'ok');
  assert.match(macro.payloadText, /STAREA ECONOMIEI/);
  assert.match(macro.payloadText, /SCENARII DE STRES/);
});

test('buildPreBuyChecklist generează 8 criterii cu surse și date exacte', async () => {
  const snapshot = createTestSnapshot();
  const checklist = await buildPreBuyChecklist('AAPL', snapshot, { 'thesis-defined': true });
  assert.equal(checklist.ticker, 'AAPL');
  assert.equal(checklist.items.length, 8);
  assert.equal(checklist.items[0].userConfirmed, true);
  assert.ok(checklist.passedCount + checklist.attentionCount + checklist.failedCount + checklist.unavailableCount === 8);

  const missingChecklist = await buildPreBuyChecklist('UNKNOWN_XYZ', snapshot);
  assert.equal(missingChecklist.unavailableCount, 1);
  assert.equal(missingChecklist.items[0].status, 'indisponibil');
});

test('evaluateThesisAgainstCurrentData detectează modificări față de snapshot-ul inițial', () => {
  const thesis = SEED_INVESTMENT_THESES[0];
  const diff = evaluateThesisAgainstCurrentData(thesis, MOCK_COMPANIES.MSFT, []);
  assert.ok(diff.changes.length >= 3);
  assert.match(diff.summary, /Comparație față de referința/);
});

test('contextCompressor împarte textul în bucăți etichetate și rezumă istoricul pentru GGUF', () => {
  const longText = Array.from({ length: 40 }, (_, i) => `Linia ${i + 1}: indicator financiar și explicație detaliată.`).join('\n');
  const chunks = chunkText(longText, 400);
  assert.ok(chunks.length >= 3);
  assert.match(chunks[0], /^\[Bucata 1\/\d+\]/);

  const compacted = compactToolPayload(longText, 700);
  assert.equal(compacted.chunked, true);
  assert.ok(compacted.chunksCount >= 2);
  assert.ok(compacted.text.length <= 700);

  const history = Array.from({ length: 8 }, (_, i) => ({
    role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `Mesaj ${i + 1} cu conținut suficient de lung despre acțiuni, dividende și randament XIRR în portofoliu.`,
  }));
  const summarized = summarizeConversationHistory(history, 400, 2);
  assert.equal(summarized.summarizedCount, 6);
  assert.equal(summarized.messages.length, 3);
  assert.match(summarized.messages[0].content, /Rezumat compact/);
  assert.ok(estimateTokens('12345678') >= 2);
});

test('agentGuardrails elimină ordinele imperative și promisiunile și delimitează Fapte vs Opinii', () => {
  const unsafe = sanitizeAndEnforceAgentGuardrails(
    'Acțiunea AAPL va crește sigur. Cumpără acum pentru un randament garantat!',
  );
  assert.equal(unsafe.adjusted, true);
  assert.doesNotMatch(unsafe.text, /cumpără acum/i);
  assert.doesNotMatch(unsafe.text, /randament garantat/i);
  assert.match(unsafe.text, /Delimitare Fapte vs\. Opinii/);

  const empty = sanitizeAndEnforceAgentGuardrails('   ');
  assert.match(empty.text, /Nu știu/);
});

test('parseReactToolCall și runAgentTurn execută bucla de tool calling cu un model local GGUF simulat', async () => {
  const parsed = parseReactToolCall(
    '<<<TOOL_CALL>>>{"tool":"search_lessons","args":{"query":"XIRR"}}<<<END_TOOL_CALL>>>',
  );
  assert.deepEqual(parsed, { tool: 'search_lessons', args: { query: 'XIRR' } });

  let calls = 0;
  const mockLocalAdapter: IAiProviderAdapter = {
    descriptor: {
      id: 'local_openai',
      label: 'Ollama Local Test',
      subtitle: 'Mock GGUF',
      requiresApiKey: false,
      requiresBaseUrl: true,
      defaultModel: 'llama3.1:8b',
    },
    async sendMessage({ messages }) {
      calls += 1;
      if (calls === 1) {
        return '<<<TOOL_CALL>>>{"tool":"compare_companies","args":{"tickers":["AAPL","MSFT"]}}<<<END_TOOL_CALL>>>';
      }
      const last = messages[messages.length - 1]?.content ?? '';
      assert.match(last, /OBSERVAȚIE UNEALTĂ compare_companies/);
      return 'Fapte: AAPL și MSFT au marje nete solide conform datelor din unelte.\nOpinii / Interpretări educative: Evaluarea P/E cere disciplină. Cumpără acum nu este o opțiune recomandată.';
    },
  };

  const result = await runAgentTurn({
    messages: [{ role: 'user', content: 'Compară AAPL cu MSFT pentru portofoliul meu.' }],
    snapshot: createTestSnapshot(),
    settings: LOCAL_SETTINGS,
    mode: 'chat',
    adapterOverride: mockLocalAdapter,
  });

  assert.equal(calls, 2);
  assert.ok(result.toolTraces.some((t) => t.tool === 'compare_companies'));
  assert.ok(result.sourcesCited.length >= 1);
  assert.equal(result.compactContextUsed.enabled, true);
  assert.doesNotMatch(result.replyText, /cumpără acum/i);
});

test('buildWeeklySummaryContext colectează toate cele 8 unelte de rezumat săptămânal (inclusiv macro)', async () => {
  const snapshot = createTestSnapshot();
  const weekly = await buildWeeklySummaryContext(snapshot);
  assert.equal(weekly.length, 8);
  assert.ok(weekly.some((r) => r.trace.tool === 'read_portfolio'));
  assert.ok(weekly.some((r) => r.trace.tool === 'check_investment_thesis'));
  assert.ok(weekly.some((r) => r.trace.tool === 'read_macro_context'));
});

test('buildDeterministicMacroAnalysis generează sinteză macro structurată conformă cu regulile educative', () => {
  const snapshot = createTestSnapshot();
  const raw = buildDeterministicMacroAnalysis(snapshot);
  const checked = sanitizeAndEnforceAgentGuardrails(raw);
  assert.match(checked.text, /\*\*Fapte\*\*/);
  assert.match(checked.text, /Opinii \/ Interpretări educative/);
  assert.match(checked.text, /\*\*Ce nu știu:\*\*/);
  assert.match(checked.text, /Expunerea portofoliului tău/);
  assert.doesNotMatch(checked.text, /cumpără acum|vinde acum|randament garantat/i);
});
