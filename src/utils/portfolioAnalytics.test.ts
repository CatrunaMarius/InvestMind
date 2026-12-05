import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { BENCHMARKS } from '../data/benchmarks';
import { SEED_TRANSACTIONS } from '../data/seedPortfolio';
import { calculatePortfolioSummary } from './portfolioCalc';
import {
  buildBenchmarkComparison,
  buildSectorIndustryExposure,
  calculateCorrelationMatrix,
  calculateRebalancePlan,
  calculateReturnMetrics,
  calculateRiskMetrics,
  calculateXirr,
  computeTreemapRects,
  evaluateConcentrationBreaches,
  runMonteCarloSimulation,
  simulateMarketDropScenario,
} from './portfolioAnalytics';

test('calculateXirr calculează corect randamentul anualizat pentru fluxuri datate', () => {
  const xirr = calculateXirr([
    { date: '2025-01-01', amount: -1000 },
    { date: '2026-01-01', amount: 1120 },
  ]);
  assert.ok(xirr !== null);
  assert.ok(Math.abs(xirr - 12) < 0.25, `Expected ~12%, got ${xirr}`);

  // Depunere suplimentară la mijlocul anului -> XIRR mai mare decât 10% simplu
  const staggered = calculateXirr([
    { date: '2025-01-01', amount: -1000 },
    { date: '2025-07-02', amount: -2000 },
    { date: '2026-01-01', amount: 3300 },
  ]);
  assert.ok(staggered !== null && staggered > 13 && staggered < 17);
});

test('calculateReturnMetrics și calculateRiskMetrics produc indicatori coerenți pe portofoliul seed', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const returns = calculateReturnMetrics(SEED_TRANSACTIONS, summary, MOCK_COMPANIES, '2026-12-01');
  assert.ok(Number.isFinite(returns.totalReturnPercent));
  assert.ok(returns.cagrPercent !== null);
  assert.ok(returns.twrPercent !== null);
  assert.ok(returns.xirrPercent !== null);

  const risk = calculateRiskMetrics(summary, MOCK_COMPANIES, BENCHMARKS.SP500, 4.0);
  assert.ok(risk.volatilityPercent !== null && risk.volatilityPercent > 0);
  assert.ok(risk.maxDrawdownPercent !== null && risk.maxDrawdownPercent <= 0);
  assert.ok(risk.beta !== null);
  assert.ok(risk.sharpeRatio !== null);
  assert.ok(risk.sortinoRatio !== null);
  assert.ok(risk.var95Percent !== null && risk.var95Value !== null);
});

test('calculateCorrelationMatrix și evaluateConcentrationBreaches funcționează corect', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const corr = calculateCorrelationMatrix(summary, MOCK_COMPANIES);
  assert.equal(corr.tickers.length, summary.positions.length);
  for (let i = 0; i < corr.tickers.length; i++) {
    assert.equal(corr.matrix[i][i], 1);
    for (let j = 0; j < corr.tickers.length; j++) {
      assert.ok(corr.matrix[i][j] >= -1 && corr.matrix[i][j] <= 1);
      assert.equal(corr.matrix[i][j], corr.matrix[j][i]);
    }
  }

  const breaches = evaluateConcentrationBreaches(summary, {
    maxCompanyPercent: 15,
    maxSectorPercent: 30,
    maxCountryPercent: 40,
  });
  assert.ok(breaches.length > 0);
});

test('buildBenchmarkComparison și calculateRebalancePlan produc valori exacte', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const comp = buildBenchmarkComparison(summary, MOCK_COMPANIES, BENCHMARKS.BET);
  assert.ok(comp.points.length >= 10);
  assert.equal(comp.points[0].portfolioIndex, 100);
  assert.equal(comp.points[0].benchmarkIndex, 100);

  const equalTarget = 100 / summary.positions.length;
  const targets = Object.fromEntries(summary.positions.map((p) => [p.ticker, equalTarget]));
  const plan = calculateRebalancePlan(summary, targets, 1000);
  assert.ok(Math.abs(plan.totalTargetPercent - 100) < 0.01);
  assert.equal(plan.rows.length, summary.positions.length);
  const netDelta = plan.rows.reduce((s, r) => s + r.deltaValue, 0);
  assert.ok(Math.abs(netDelta - 1000) < 1);
});

test('runMonteCarloSimulation respectă ordinea percentilelor P10 <= P50 <= P90', () => {
  const mc = runMonteCarloSimulation({
    initialValue: 10000,
    monthlyContribution: 200,
    expectedReturnPercent: 8,
    volatilityPercent: 16,
    years: 10,
    simulations: 300,
    seed: 42,
  });
  assert.equal(mc.points.length, 11);
  assert.ok(mc.finalP10 <= mc.finalP50);
  assert.ok(mc.finalP50 <= mc.finalP90);
  assert.equal(mc.totalContributed, 10000 + 200 * 120);
});

test('simulateMarketDropScenario calculează corect impactul scăderilor (-10%, -20%, -30%) asupra valorii și alocării de cash', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const cash = 3000;

  const drop20 = simulateMarketDropScenario({
    summary,
    companiesByTicker: MOCK_COMPANIES,
    dropPercent: -20,
    currentCashDisplay: cash,
    shockMode: 'uniform',
  });

  assert.equal(drop20.dropPercent, -20);
  assert.ok(Math.abs(drop20.after.investedValue - summary.totalValue * 0.8) < 0.5);
  assert.ok(Math.abs(drop20.after.totalWealthValue - (summary.totalValue * 0.8 + cash)) < 0.5);

  const expectedCashBefore = (cash / (summary.totalValue + cash)) * 100;
  const expectedCashAfter = (cash / (summary.totalValue * 0.8 + cash)) * 100;
  assert.ok(Math.abs(drop20.before.cashAllocationPercent - expectedCashBefore) < 0.05);
  assert.ok(Math.abs(drop20.after.cashAllocationPercent - expectedCashAfter) < 0.05);
  // Pe măsură ce acțiunile scad, ponderea cash-ului crește
  assert.ok(drop20.after.cashAllocationPercent > drop20.before.cashAllocationPercent);
  assert.ok(drop20.cashAllocationDeltaPp > 0);

  // -30% scade valoarea investită mai mult decât -10%
  const drop10 = simulateMarketDropScenario({
    summary,
    companiesByTicker: MOCK_COMPANIES,
    dropPercent: -10,
    currentCashDisplay: cash,
    shockMode: 'uniform',
  });
  const drop30 = simulateMarketDropScenario({
    summary,
    companiesByTicker: MOCK_COMPANIES,
    dropPercent: -30,
    currentCashDisplay: cash,
    shockMode: 'uniform',
  });
  assert.ok(drop30.after.investedValue < drop20.after.investedValue);
  assert.ok(drop20.after.investedValue < drop10.after.investedValue);
  assert.ok(drop30.after.cashAllocationPercent > drop10.after.cashAllocationPercent);

  // Edge case: cash 0 -> alocare cash 0% atât înainte cât și după
  const zeroCash = simulateMarketDropScenario({
    summary,
    companiesByTicker: MOCK_COMPANIES,
    dropPercent: -20,
    currentCashDisplay: 0,
  });
  assert.equal(zeroCash.before.cashAllocationPercent, 0);
  assert.equal(zeroCash.after.cashAllocationPercent, 0);

  // Mod Beta-adjusted diferențiază pozițiile după Beta istoric
  const betaSim = simulateMarketDropScenario({
    summary,
    companiesByTicker: MOCK_COMPANIES,
    dropPercent: -20,
    currentCashDisplay: cash,
    shockMode: 'beta_adjusted',
    benchmark: BENCHMARKS.SP500,
  });
  assert.equal(betaSim.shockMode, 'beta_adjusted');
  assert.equal(betaSim.positions.length, summary.positions.length);
  assert.ok(betaSim.positions.every((p) => p.valueAfter >= 0 && p.appliedDropPercent <= 0));
});

test('buildSectorIndustryExposure și computeTreemapRects calculează corect diversificarea și dreptunghiurile', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const exposure = buildSectorIndustryExposure(summary, MOCK_COMPANIES, 25);

  assert.ok(exposure.sectorCount >= 3);
  assert.ok(exposure.industryCount >= exposure.sectorCount);
  assert.ok(exposure.hhiScore > 0 && exposure.hhiScore <= 10000);
  assert.ok(exposure.effectiveSectors > 1);
  assert.ok(exposure.topSector !== null);
  assert.ok(exposure.topIndustry !== null);

  const sumWeights = exposure.sectors.reduce((s, sec) => s + sec.weightPercent, 0);
  assert.ok(Math.abs(sumWeights - 100) < 0.25);

  const rects = computeTreemapRects(
    exposure.sectors.map((s) => ({ item: s.sector, value: s.valueDisplay })),
    680,
    290,
  );
  assert.equal(rects.length, exposure.sectors.length);
  const totalArea = rects.reduce((s, r) => s + r.w * r.h, 0);
  assert.ok(Math.abs(totalArea - 680 * 290) < 1);
  assert.ok(rects.every((r) => r.w > 0 && r.h > 0));
});


