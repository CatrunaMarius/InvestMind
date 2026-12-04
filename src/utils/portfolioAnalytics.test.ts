import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { BENCHMARKS } from '../data/benchmarks';
import { SEED_TRANSACTIONS } from '../data/seedPortfolio';
import { calculatePortfolioSummary } from './portfolioCalc';
import {
  buildBenchmarkComparison,
  calculateCorrelationMatrix,
  calculateRebalancePlan,
  calculateReturnMetrics,
  calculateRiskMetrics,
  calculateXirr,
  evaluateConcentrationBreaches,
  runMonteCarloSimulation,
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
