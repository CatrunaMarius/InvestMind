import assert from 'node:assert/strict';
import test from 'node:test';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEED_TRANSACTIONS } from '../data/seedPortfolio';
import { runAgentTurn } from '../services/ai/agentEngine';
import type { AiContextSnapshot, AiSettings, IAiProviderAdapter } from '../services/ai/types';
import { calculatePortfolioSummary } from './portfolioCalc';
import {
  buildDeterministicCompanyReading,
  buildDeterministicMetricExplanation,
  getExplanationById,
  listAllExplanations,
  resolveExplanationContext,
  searchGlossaryExplanations,
} from './explanationEngine';

const DEFAULT_AI_SETTINGS: AiSettings = {
  activeProvider: 'gemini_server',
  models: {
    gemini_server: 'gemini-2.5-flash',
    gemini_direct: 'gemini-2.5-flash',
    anthropic: 'claude-sonnet-4-20250514',
    openai: 'gpt-4o-mini',
    grok: 'grok-3-mini',
    local_openai: 'llama3.2',
  },
  localBaseUrl: 'http://localhost:11434/v1',
  localCompactMode: false,
};

test('explanations.json defines complete 8-section metadata and valid cross-links', () => {
  const all = listAllExplanations();
  assert.ok(all.length >= 40, 'Expected at least 40 definitions in explanations.json');

  const ids = new Set(all.map((d) => d.id));
  for (const requiredId of [
    'pe',
    'roic',
    'payoutRatio',
    'sharpe',
    'yieldCurve',
    'inflation',
    'factorEvaluationMethodology',
    'factorValuation',
    'factorGrowth',
    'factorProfitability',
    'factorMomentum',
    'factorRevisions',
    'dividendGrades',
    'epsSurprise',
    'peersComparison',
    'institutionalOwnership',
    'insiderTrading',
    'shortInterest',
    'buybackYield',
    'secFilings',
    'dcfValuation',
    'ddmValuation',
    'bullVsBear',
    'earningsTranscriptSummary',
    'yieldOnCost',
    'realizedVsForecastDividends',
    'stockSplit',
    'stockDividend',
    'assetTypeDiversification',
    'dividendChanges',
    'whatIfSimulator',
  ]) {
    assert.ok(ids.has(requiredId), `Expected explanation ID "${requiredId}" to exist`);
  }

  for (const def of all) {
    assert.ok(def.term.trim().length > 0, `Missing term for ${def.id}`);
    assert.ok(def.whatIs.trim().length > 20, `Missing whatIs for ${def.id}`);
    assert.ok(def.formula.trim().length > 0, `Missing formula for ${def.id}`);
    assert.ok(def.variables.length >= 1, `Missing variables for ${def.id}`);
    assert.ok(def.genericExample.inputs.length >= 1, `Missing generic inputs for ${def.id}`);
    assert.ok(def.genericExample.calculationSteps.length >= 1, `Missing calc steps for ${def.id}`);
    assert.ok(def.interpretation.low && def.interpretation.medium && def.interpretation.high);
    assert.ok(
      def.interpretation.sectorNote.trim().length > 10,
      `Missing sectorNote for ${def.id}`,
    );
    if (
      def.category === 'Evaluare' ||
      def.category === 'Profitabilitate & Bilanț' ||
      def.category === 'Dividende'
    ) {
      assert.ok(
        Object.keys(def.interpretation.sectorDifferences).length >= 1,
        `Missing sector diffs for ${def.id}`,
      );
    }
    assert.ok(def.trapsAndLimits.length >= 2, `Missing traps for ${def.id}`);
    assert.ok(def.relatedIds.length >= 2, `Missing relatedIds for ${def.id}`);
    for (const rel of def.relatedIds) {
      assert.ok(ids.has(rel), `Invalid relatedId "${rel}" in ${def.id}`);
    }
    assert.ok(def.sectorBenchmarks.default, `Missing default sectorBenchmark for ${def.id}`);
    assert.ok(def.historicalNorm5Y10Y.trim().length > 10, `Missing historicalNorm5Y10Y for ${def.id}`);
  }
});

test('searchGlossaryExplanations matches without Romanian diacritics and by category', () => {
  const inflationMatches = searchGlossaryExplanations('inflatie', 'Macroeconomie & Grafice');
  assert.ok(inflationMatches.some((item) => item.id === 'inflation'));

  const curveMatches = searchGlossaryExplanations('curba randamentelor', 'ALL');
  assert.ok(curveMatches.some((item) => item.id === 'yieldCurve'));

  const sharpeMatches = searchGlossaryExplanations('sharpe', 'Portofoliu & Risc');
  assert.ok(sharpeMatches.some((item) => item.id === 'sharpe'));
});

test('resolveExplanationContext prioritizes real portfolio company and falls back to generic when portfolio is empty', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');

  const withPortfolio = resolveExplanationContext('pe', {
    portfolioSummary: summary,
    activeCompany: MOCK_COMPANIES.AAPL,
    companiesByTicker: MOCK_COMPANIES,
  });
  assert.ok(withPortfolio);
  assert.equal(withPortfolio.example.isPortfolioCompany, true);
  assert.ok(withPortfolio.example.companyLabel.includes('AAPL'));
  assert.ok(withPortfolio.comparison.sectorAverageText.includes('26,5x'));
  assert.ok(
    withPortfolio.comparison.historicalRangeText.includes('Minim') ||
      withPortfolio.comparison.historicalRangeText.includes('Preț minim'),
  );
  assert.ok(withPortfolio.simplerAiPrompt.includes('AAPL'));
  assert.ok(withPortfolio.detailedAiPrompt.includes('P/E'));

  const emptySummary = calculatePortfolioSummary([], MOCK_COMPANIES, 'USD');
  const genericFallback = resolveExplanationContext('pe', {
    portfolioSummary: emptySummary,
    activeCompany: null,
    companiesByTicker: MOCK_COMPANIES,
  });
  assert.ok(genericFallback);
  assert.equal(genericFallback.example.isPortfolioCompany, false);
  assert.ok(genericFallback.example.companyLabel.toLowerCase().includes('generic'));
});

test('deterministic company reading and metric explanation synthesize indicators without buy/sell advice', () => {
  const reading = buildDeterministicCompanyReading(MOCK_COMPANIES.AAPL);
  assert.ok(reading.includes('1. Puncte forte:'));
  assert.ok(reading.includes('2. Puncte slabe și semne de întrebare:'));
  assert.ok(reading.includes('3. Ce să verific mai departe:'));
  assert.ok(reading.toLowerCase().includes('fără nicio recomandare de cumpărare sau vânzare'));
  assert.ok(!/cumpără acum|vinde acum/i.test(reading));

  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const resolved = resolveExplanationContext('roic', {
    portfolioSummary: summary,
    activeCompany: MOCK_COMPANIES.MSFT,
    companiesByTicker: MOCK_COMPANIES,
  });
  assert.ok(resolved);
  const simpleText = buildDeterministicMetricExplanation(resolved, 'simpler');
  const detailedText = buildDeterministicMetricExplanation(resolved, 'detailed');
  assert.ok(simpleText.includes('ROIC'));
  assert.ok(detailedText.includes('Formulă:'));
  assert.ok(getExplanationById('non-existent') === null);
});

test('runAgentTurn supports read_company mode via adapterOverride with pre-collected company tools', async () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const snapshot: AiContextSnapshot = {
    portfolio: summary,
    activeCompany: MOCK_COMPANIES.AAPL,
    companiesByTicker: MOCK_COMPANIES,
    transactions: SEED_TRANSACTIONS,
  };

  let capturedSystemPrompt = '';
  const mockAdapter: IAiProviderAdapter = {
    descriptor: {
      id: 'gemini_server',
      label: 'Gemini Mock',
      subtitle: 'Unit test mock',
      requiresApiKey: false,
      requiresBaseUrl: false,
      defaultModel: 'gemini-2.5-flash',
    },
    sendMessage: async ({ systemInstruction }) => {
      capturedSystemPrompt = systemInstruction;
      return [
        'Fapte: AAPL este în sectorul Tehnologie cu marjă netă ridicată și FCF pozitiv.',
        '1. Puncte forte: ROIC și flux de numerar puternice.',
        '2. Puncte slabe și semne de întrebare: P/E ridicat și D/E contabil ridicat din răscumpărări.',
        '3. Ce să verific mai departe: ritmul de creștere a serviciilor. Fără recomandare de cumpărare sau vânzare.',
      ].join('\n');
    },
  };

  const response = await runAgentTurn({
    messages: [{ role: 'user', content: 'Citește-mi compania AAPL' }],
    snapshot,
    settings: DEFAULT_AI_SETTINGS,
    mode: 'read_company',
    targetTicker: 'AAPL',
    adapterOverride: mockAdapter,
  });

  assert.match(capturedSystemPrompt, /citește-mi compania/i);
  assert.ok(response.toolTraces.some((tc) => tc.tool === 'get_company_data'));
  assert.ok(response.replyText.includes('Puncte forte'));
  assert.ok(response.replyText.includes('Ce să verific mai departe'));
});
