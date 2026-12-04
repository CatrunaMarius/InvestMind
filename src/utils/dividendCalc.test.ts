import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../data/seekingAlphaData';
import {
  assessDividendCutRisk,
  buildPortfolioDividendCalendar,
  buildRealizedAndForecastedDividends,
  buildUnifiedKeyDatesCalendar,
  calculateDividendSafety,
  calculateNetDividend,
  calculateNetDividendWithFees,
  calculatePassiveIncomeGoal,
  calculatePortfolioDividendNetSummary,
  classifyDividendProfile,
  computePortfolioYoyDividendGrowth,
  DEFAULT_DIVIDEND_TAX_CONFIG,
  detectPortfolioDividendChanges,
  getEffectiveTaxPercentForCountry,
  simulateDrip,
} from './dividendCalc';
import { calculatePortfolioSummary } from './portfolioCalc';
import type { DividendTaxConfig, Transaction } from '../types/finance';

test('calculateDividendSafety tratează corect o companie fără dividende (AMZN) și una plătitoare (JNJ)', () => {
  const amznSafety = calculateDividendSafety(MOCK_COMPANIES.AMZN);
  assert.equal(amznSafety.available, false);
  assert.equal(amznSafety.totalScore, null);
  assert.equal(amznSafety.factors.length, 0);

  const jnjSafety = calculateDividendSafety(MOCK_COMPANIES.JNJ);
  assert.equal(jnjSafety.available, true);
  assert.ok(jnjSafety.totalScore !== null && jnjSafety.totalScore >= 75);
  assert.ok(jnjSafety.factors.length >= 4);
});

test('simulateDrip produce mai multă valoare cu reinvestirea dividendelor decât fără', () => {
  const rows = simulateDrip({
    initialInvestment: 10000,
    monthlyContribution: 200,
    initialSharePrice: 100,
    dividendYieldPercent: 4,
    dividendGrowthPercent: 5,
    priceAppreciationPercent: 6,
    years: 20,
  });

  assert.equal(rows.length, 20);
  const lastYear = rows[rows.length - 1];
  assert.ok(lastYear.withDripValue > lastYear.withoutDripValue);
  assert.ok(lastYear.annualDividendWithDrip > 0);
});

test('buildPortfolioDividendCalendar generează evenimente lunare brut & net cu impozit pe țară configurabil', () => {
  const txs: Transaction[] = [
    {
      id: 'd1',
      ticker: 'O',
      type: 'BUY',
      quantity: 10,
      price: 55,
      date: '2026-01-05',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'd2',
      ticker: 'AMZN',
      type: 'BUY',
      quantity: 2,
      price: 200,
      date: '2026-01-05',
      commission: 0,
      currency: 'USD',
    },
  ];
  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');
  const customTax: DividendTaxConfig = {
    ...DEFAULT_DIVIDEND_TAX_CONFIG,
    SUA: {
      country: 'SUA',
      withholdingTaxPercent: 30,
      romaniaTaxPercent: 0,
    },
  };
  const calendar = buildPortfolioDividendCalendar(summary.positions, MOCK_COMPANIES, 'USD', customTax);
  // O plătește lunar (12 luni), AMZN nu plătește dividende
  assert.equal(calendar.length, 12);
  assert.ok(
    calendar.every(
      (e) =>
        e.ticker === 'O' &&
        e.estimatedAmountDisplay > 0 &&
        e.taxRatePercent === 30 &&
        typeof e.netAmountDisplay === 'number' &&
        Math.abs(e.netAmountDisplay - Number((e.estimatedAmountDisplay * 0.7).toFixed(2))) <= 0.02,
    ),
  );

  const netSummary = calculatePortfolioDividendNetSummary(summary.positions, MOCK_COMPANIES, customTax);
  assert.equal(netSummary.effectiveTaxPercent, 30);
  assert.ok(netSummary.totalNetAnnual < netSummary.totalGrossAnnual);
});

test('getEffectiveTaxPercentForCountry și calculateNetDividend calculează reținerea la sursă + impozitul RO', () => {
  const config: DividendTaxConfig = {
    ...DEFAULT_DIVIDEND_TAX_CONFIG,
    SUA: {
      country: 'SUA',
      withholdingTaxPercent: 10,
      romaniaTaxPercent: 2,
    },
  };
  assert.equal(getEffectiveTaxPercentForCountry('SUA', config), 12);
  const net = calculateNetDividend(1000, 'SUA', config);
  assert.equal(net.taxAmount, 120);
  assert.equal(net.netAmount, 880);
});

test('assessDividendCutRisk evaluează semnalele și tratează corect lipsa FCF/datoriei la bănci', () => {
  const jnjRisk = assessDividendCutRisk(MOCK_COMPANIES.JNJ);
  assert.equal(jnjRisk.available, true);
  assert.equal(jnjRisk.riskLevel, 'scazut');
  assert.equal(jnjRisk.signals.length, 4);

  const snnRisk = assessDividendCutRisk(MOCK_COMPANIES['SNN.RO']);
  assert.equal(snnRisk.available, true);
  assert.ok(snnRisk.riskLevel === 'moderat' || snnRisk.riskLevel === 'ridicat');

  const tlvRisk = assessDividendCutRisk(MOCK_COMPANIES['TLV.RO']);
  const fcfSignal = tlvRisk.signals.find((s) => s.id === 'fcf-payout');
  assert.equal(fcfSignal?.severity, 'indisponibil');

  const amznRisk = assessDividendCutRisk(MOCK_COMPANIES.AMZN);
  assert.equal(amznRisk.available, false);
  assert.equal(amznRisk.riskLevel, 'fara_dividende');
});

test('classifyDividendProfile încadrează corect companiile în Kings, Aristocrats, Growth, High Yield, Capcană și Fără dividende', () => {
  assert.equal(classifyDividendProfile(MOCK_COMPANIES.JNJ).id, 'dividend_king');
  assert.equal(classifyDividendProfile(MOCK_COMPANIES.KO).id, 'dividend_king');
  assert.equal(classifyDividendProfile(MOCK_COMPANIES.O).id, 'dividend_aristocrat');
  assert.equal(classifyDividendProfile(MOCK_COMPANIES.AAPL).id, 'dividend_growth');
  assert.equal(classifyDividendProfile(MOCK_COMPANIES['TLV.RO']).id, 'high_yield');
  assert.equal(classifyDividendProfile(MOCK_COMPANIES['SNN.RO']).id, 'yield_trap');
  assert.equal(classifyDividendProfile(MOCK_COMPANIES.AMZN).id, 'no_dividend');
});

test('calculatePassiveIncomeGoal calculează exact capitalul și randamentul necesar pentru X lei/lună', () => {
  const res = calculatePassiveIncomeGoal({
    monthlyNetTarget: 2500,
    goalCurrency: 'RON',
    assumedYieldPercent: 5,
    effectiveTaxPercent: 10,
    currentPortfolioValueDisplay: 100000,
    currentPortfolioCurrency: 'RON',
    currentAnnualNetDividendDisplay: 6000,
  });

  assert.equal(res.annualNetTarget, 30000);
  assert.equal(res.annualGrossTarget, 33333.33);
  assert.equal(res.requiredCapital, 666666.67);
  assert.equal(res.currentMonthlyNetInGoalCurrency, 500);
  assert.equal(res.progressPercent, 20);
  assert.equal(res.additionalCapitalNeeded, 566666.67);
  assert.equal(res.requiredYieldOnCurrentCapital, 33.33);
  assert.equal(res.scenarios.length, 5);
});

test('calculateNetDividendWithFees și buildRealizedAndForecastedDividends deduc taxele și comisioanele și generează 24 luni + 6 ani', () => {
  const feeRes = calculateNetDividendWithFees(100, 'SUA', DEFAULT_DIVIDEND_TAX_CONFIG, 5);
  assert.equal(feeRes.taxAmount, 10);
  assert.equal(feeRes.commissionAmount, 4.5);
  assert.equal(feeRes.netAmount, 85.5);

  const txs: Transaction[] = [
    {
      id: 'rf1',
      ticker: 'KO',
      type: 'BUY',
      quantity: 50,
      price: 60,
      date: '2025-06-01',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'rf2',
      ticker: 'SCHD',
      type: 'BUY',
      quantity: 30,
      price: 27,
      date: '2026-01-15',
      commission: 0,
      currency: 'USD',
    },
  ];

  const series0 = buildRealizedAndForecastedDividends(
    txs,
    MOCK_COMPANIES,
    'USD',
    DEFAULT_DIVIDEND_TAX_CONFIG,
    0,
  );
  const series5 = buildRealizedAndForecastedDividends(
    txs,
    MOCK_COMPANIES,
    'USD',
    DEFAULT_DIVIDEND_TAX_CONFIG,
    5,
  );

  assert.equal(series0.monthly.length, 24);
  assert.equal(series0.monthly.filter((p) => p.kind === 'realizat').length, 12);
  assert.equal(series0.monthly.filter((p) => p.kind === 'prognozat').length, 12);
  assert.equal(series0.annual.length, 6);
  assert.equal(series0.annual[0].kind, 'realizat');
  assert.ok(series0.totalRealized12MNet > 0);
  assert.ok(series0.totalForecast12MNet > 0);
  assert.ok(series5.totalForecast12MNet < series0.totalForecast12MNet);
});

test('computePortfolioYoyDividendGrowth, buildUnifiedKeyDatesCalendar și detectPortfolioDividendChanges funcționează determinist', () => {
  const txs: Transaction[] = [
    {
      id: 'u1',
      ticker: 'AAPL',
      type: 'BUY',
      quantity: 10,
      price: 200,
      date: '2026-01-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'u2',
      ticker: 'SNN.RO',
      type: 'BUY',
      quantity: 40,
      price: 44,
      date: '2026-02-10',
      commission: 0,
      currency: 'RON',
    },
  ];
  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');
  const yoy = computePortfolioYoyDividendGrowth(
    summary.positions,
    MOCK_COMPANIES,
    SEEKING_ALPHA_SUPPLEMENTS,
  );
  assert.ok(yoy !== null && Number.isFinite(yoy));

  const calendar = buildUnifiedKeyDatesCalendar(
    summary.positions,
    MOCK_COMPANIES,
    SEEKING_ALPHA_SUPPLEMENTS,
    'USD',
    DEFAULT_DIVIDEND_TAX_CONFIG,
    0,
    new Set(['MSFT']),
  );
  assert.ok(calendar.some((e) => e.type === 'ex_dividend'));
  assert.ok(calendar.some((e) => e.type === 'payment'));
  assert.ok(calendar.some((e) => e.type === 'earnings'));
  assert.ok(calendar.some((e) => e.type === 'split'));

  const changes = detectPortfolioDividendChanges(
    Object.values(MOCK_COMPANIES),
    summary.positions,
    SEEKING_ALPHA_SUPPLEMENTS,
  );
  assert.ok(changes.length >= 3);
  // Deținerile din portofoliu și tăierile/suspendările au prioritate
  assert.equal(changes[0].inPortfolio, true);
  assert.equal(changes[0].changeType, 'taiat');
});
