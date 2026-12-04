import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASELINE_ECONOMIC_CALENDAR,
  BASELINE_MACRO_INDICATORS,
  MACRO_BASELINE_SOURCE_STATUSES,
} from '../data/macroBaseline';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEED_TRANSACTIONS } from '../data/seedPortfolio';
import { mergeMacroOverrides } from '../services/macroProvider/MacroProviders';
import type { MacroIndicator, MacroSnapshot } from '../types/finance';
import {
  assessPortfolioMacroExposure,
  evaluateEconomicCycle,
  simulateMacroScenarios,
} from './macroCycleEngine';
import { calculatePortfolioSummary } from './portfolioCalc';

function cloneIndicatorsWithOverrides(
  overrides: Record<string, { latestValue: number; historyTail?: number[] }>,
): MacroIndicator[] {
  return BASELINE_MACRO_INDICATORS.map((ind) => {
    const ov = overrides[ind.id];
    if (!ov) {
      return { ...ind, history: ind.history.map((p) => ({ ...p })) };
    }
    const nextHistory = ind.history.map((p) => ({ ...p }));
    if (ov.historyTail && ov.historyTail.length > 0) {
      const start = Math.max(0, nextHistory.length - ov.historyTail.length);
      ov.historyTail.forEach((val, idx) => {
        if (nextHistory[start + idx]) {
          nextHistory[start + idx].value = val;
        }
      });
    } else if (nextHistory.length > 0) {
      nextHistory[nextHistory.length - 1].value = ov.latestValue;
    }
    return {
      ...ind,
      latestValue: ov.latestValue,
      history: nextHistory,
    };
  });
}

test('evaluateEconomicCycle clasifică corect toate cele 4 faze pe baza regulilor transparente', () => {
  // 1. Baseline curent → Încetinire (Late-Cycle)
  const baselineCycle = evaluateEconomicCycle(BASELINE_MACRO_INDICATORS);
  assert.equal(baselineCycle.phase, 'incetinire');
  assert.equal(baselineCycle.rules.length, 7);
  assert.equal(baselineCycle.signals.length, 3);
  assert.equal(baselineCycle.signals[2].levelLabel, 'Moderat-restrictive');
  assert.match(baselineCycle.methodologyNote, /NU reprezintă o predicție/i);

  // 2. Expansiune
  const expansionInds = cloneIndicatorsWithOverrides({
    us_gdp_yoy: { latestValue: 2.9 },
    pmi_manufacturing: { latestValue: 53.2 },
    pmi_services: { latestValue: 55.4 },
    yield_curve_10y_2y: { latestValue: 0.85, historyTail: [0.4, 0.55, 0.7, 0.85] },
    us_unemployment: { latestValue: 3.7, historyTail: [3.7, 3.7, 3.7, 3.7] },
    lei_leading: { latestValue: 101.2, historyTail: [100.1, 100.5, 100.9, 101.2] },
    credit_spread_hy: { latestValue: 2.9 },
    vix: { latestValue: 13.8 },
    retail_sales: { latestValue: 4.1 },
  });
  const expCycle = evaluateEconomicCycle(expansionInds);
  assert.equal(expCycle.phase, 'expansiune');
  assert.ok(expCycle.compositeScore >= 35);

  // 3. Recesiune (PIB negativ, șomaj în urcare, stres de credit)
  const recessionInds = cloneIndicatorsWithOverrides({
    us_gdp_yoy: { latestValue: -0.9 },
    pmi_manufacturing: { latestValue: 44.2 },
    pmi_services: { latestValue: 47.0 },
    yield_curve_10y_2y: { latestValue: -0.45, historyTail: [-0.8, -0.7, -0.6, -0.45] },
    us_unemployment: { latestValue: 5.2, historyTail: [4.1, 4.4, 4.8, 5.2] },
    lei_leading: { latestValue: 97.4, historyTail: [98.9, 98.3, 97.8, 97.4] },
    credit_spread_hy: { latestValue: 6.2 },
    vix: { latestValue: 32.5 },
    retail_sales: { latestValue: -1.1 },
  });
  const recCycle = evaluateEconomicCycle(recessionInds);
  assert.equal(recCycle.phase, 'recesiune');
  assert.equal(recCycle.signals[0].severity, 'ridicat');

  // 4. Recuperare (PIB 0..2.2, LEI în urcare > 0.15 în ultimele 3L, PMI mfg >= 49.5, spread >= 0.35)
  const recoveryInds = cloneIndicatorsWithOverrides({
    us_gdp_yoy: { latestValue: 1.5 },
    pmi_manufacturing: { latestValue: 50.2 },
    pmi_services: { latestValue: 52.0 },
    yield_curve_10y_2y: { latestValue: 0.65, historyTail: [0.2, 0.35, 0.5, 0.65] },
    lei_leading: { latestValue: 99.6, historyTail: [98.6, 98.9, 99.3, 99.6] },
    us_unemployment: { latestValue: 4.6, historyTail: [4.7, 4.7, 4.6, 4.6] },
  });
  const recovCycle = evaluateEconomicCycle(recoveryInds);
  assert.equal(recovCycle.phase, 'recuperare');
});

test('evaluateEconomicCycle semnalează corect presiunea inflaționistă și condițiile financiare restrictive', () => {
  const highInflInds = cloneIndicatorsWithOverrides({
    us_cpi: { latestValue: 4.4 },
    us_core_cpi: { latestValue: 4.1 },
    ro_cpi: { latestValue: 6.8 },
    wage_growth: { latestValue: 4.9 },
    oil_brent: { latestValue: 94.0 },
    fed_rate: { latestValue: 5.5 },
    credit_spread_hy: { latestValue: 4.9 },
    vix: { latestValue: 24.0 },
    dxy: { latestValue: 108.0 },
  });
  const res = evaluateEconomicCycle(highInflInds);
  const inflSig = res.signals.find((s) => s.id === 'inflation_pressure');
  const finSig = res.signals.find((s) => s.id === 'financial_conditions');
  assert.equal(inflSig?.severity, 'ridicat');
  assert.equal(finSig?.severity, 'ridicat');
});

test('assessPortfolioMacroExposure calculează sensibilitatea pe sectoare, dobânzi, inflație și valută', () => {
  const portfolio = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'RON');
  const exposure = assessPortfolioMacroExposure(
    portfolio,
    MOCK_COMPANIES,
    BASELINE_MACRO_INDICATORS,
  );

  assert.equal(exposure.hasPositions, true);
  assert.ok(
    Math.abs(exposure.cyclicalPercent + exposure.defensivePercent - 100) < 0.5,
  );
  assert.equal(exposure.buckets.length, 4);
  assert.ok(exposure.currencySplit.some((c) => c.currency === 'USD'));
  assert.ok(exposure.currencySplit.some((c) => c.currency === 'RON'));

  const emptyPortfolio = calculatePortfolioSummary([], MOCK_COMPANIES, 'RON');
  const emptyExp = assessPortfolioMacroExposure(
    emptyPortfolio,
    MOCK_COMPANIES,
    BASELINE_MACRO_INDICATORS,
  );
  assert.equal(emptyExp.hasPositions, false);
  assert.equal(emptyExp.buckets.length, 0);
});

test('simulateMacroScenarios calculează coerent impactul pe valoare și dividende pentru cele 3 scenarii', () => {
  const portfolio = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const scenarios = simulateMacroScenarios(
    portfolio,
    MOCK_COMPANIES,
    BASELINE_MACRO_INDICATORS,
  );
  assert.equal(scenarios.length, 3);

  const rateHike = scenarios.find((s) => s.id === 'rates_plus_100bps');
  const recession = scenarios.find((s) => s.id === 'recession');
  const inflation = scenarios.find((s) => s.id === 'high_inflation');

  assert.ok(rateHike && recession && inflation);

  // În scenariul Dobânzi +1%, banca (TLV.RO) are impact pozitiv, iar REIT-ul (O) negativ
  const tlvRate = rateHike.positionImpacts.find((p) => p.ticker === 'TLV.RO');
  const oRate = rateHike.positionImpacts.find((p) => p.ticker === 'O');
  assert.ok(tlvRate && tlvRate.estimatedValueDeltaPercent > 0);
  assert.ok(oRate && oRate.estimatedValueDeltaPercent < 0);

  // În recesiune, JNJ (Sănătate) scade mai puțin decât pozițiile de Tehnologie
  const jnjRec = recession.positionImpacts.find((p) => p.ticker === 'JNJ');
  const msftRec = recession.positionImpacts.find((p) => p.ticker === 'MSFT');
  assert.ok(jnjRec && msftRec);
  assert.ok(jnjRec.estimatedValueDeltaPercent > msftRec.estimatedValueDeltaPercent);

  // Scenariul de inflație include avertismentul privind puterea de cumpărare reală
  assert.ok(inflation.realPurchasingPowerNote);
});

test('mergeMacroOverrides actualizează seriile live și recalculează spread-ul 10Y–2Y', () => {
  const baseSnapshot: MacroSnapshot = {
    providerId: 'reference',
    providerLabel: 'Referință',
    fetchedAt: '2026-12-03T10:00:00Z',
    fromCache: false,
    sourceStatuses: MACRO_BASELINE_SOURCE_STATUSES,
    indicators: BASELINE_MACRO_INDICATORS.map((ind) => ({
      ...ind,
      history: ind.history.map((p) => ({ ...p })),
    })),
    calendar: BASELINE_ECONOMIC_CALENDAR,
  };

  const merged = mergeMacroOverrides(baseSnapshot, {
    fetchedAt: '2026-12-03T12:00:00Z',
    overrides: [
      { id: 'us_10y', latestValue: 4.5, publishedAt: '2026-12-03' },
      { id: 'us_2y', latestValue: 4.0, publishedAt: '2026-12-03' },
      { id: 'fx_eur_ron', latestValue: 5.05, publishedAt: '2026-12-03' },
    ],
  });

  const spread = merged.indicators.find((i) => i.id === 'yield_curve_10y_2y');
  const eurRon = merged.indicators.find((i) => i.id === 'fx_eur_ron');
  assert.equal(spread?.latestValue, 0.5);
  assert.equal(spread?.isLiveFetched, true);
  assert.equal(eurRon?.latestValue, 5.05);
  assert.equal(merged.providerId, 'official_live');
});
