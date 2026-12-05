import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../data/seekingAlphaData';
import {
  assessDividendCutRisk,
  buildDividendYieldHeatmap,
  buildHistoricalPatternDividendCalendar,
  buildNext12MonthsDividendProjection,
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
  simulatePortfolioHoldingsDrip,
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

test('buildNext12MonthsDividendProjection proiectează 12 luni secvențiale cu net/brut/cumulat din pozițiile curente', () => {
  const txs: Transaction[] = [
    {
      id: 'n12-o',
      ticker: 'O',
      type: 'BUY',
      quantity: 10,
      price: 55,
      date: '2026-01-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'n12-jnj',
      ticker: 'JNJ',
      type: 'BUY',
      quantity: 5,
      price: 155,
      date: '2026-02-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'n12-amzn',
      ticker: 'AMZN',
      type: 'BUY',
      quantity: 3,
      price: 200,
      date: '2026-03-10',
      commission: 0,
      currency: 'USD',
    },
  ];
  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');

  const proj = buildNext12MonthsDividendProjection(
    summary.positions,
    MOCK_COMPANIES,
    'USD',
    DEFAULT_DIVIDEND_TAX_CONFIG,
    2,
    '2026-12-01',
  );

  assert.equal(proj.months.length, 12);
  assert.equal(proj.months[0].monthKey, '2027-01');
  assert.equal(proj.months[11].monthKey, '2027-12');
  // O plătește lunar -> toate cele 12 luni au cel puțin 1 plătitor și sumă > 0
  assert.ok(proj.months.every((m) => m.items.some((it) => it.ticker === 'O')));
  assert.ok(proj.months.every((m) => !m.items.some((it) => it.ticker === 'AMZN')));

  // Cumulatul crește monoton și corespunde totalului
  for (let i = 1; i < proj.months.length; i++) {
    assert.ok(proj.months[i].cumulativeNetDisplay >= proj.months[i - 1].cumulativeNetDisplay);
  }
  assert.ok(Math.abs(proj.months[11].cumulativeNetDisplay - proj.totalNet12M) < 0.02);
  assert.ok(proj.totalNet12M < proj.totalGross12M);
  assert.ok(proj.totalTax12M > 0);
  assert.ok(proj.totalCommission12M > 0);
  assert.ok(proj.peakMonth !== null);

  // Portofoliu gol
  const emptyProj = buildNext12MonthsDividendProjection([], MOCK_COMPANIES, 'USD');
  assert.equal(emptyProj.months.length, 12);
  assert.equal(emptyProj.totalGross12M, 0);
  assert.equal(emptyProj.totalNet12M, 0);
  assert.equal(emptyProj.peakMonth, null);
});

test('buildDividendYieldHeatmap sortează descrescător după randament, clasifică pragurile și calculează cota din venit', () => {
  const txs: Transaction[] = [
    {
      id: 'hm-snn',
      ticker: 'SNN.RO',
      type: 'BUY',
      quantity: 30,
      price: 45,
      date: '2026-01-10',
      commission: 0,
      currency: 'RON',
    },
    {
      id: 'hm-tlv',
      ticker: 'TLV.RO',
      type: 'BUY',
      quantity: 50,
      price: 28,
      date: '2026-01-10',
      commission: 0,
      currency: 'RON',
    },
    {
      id: 'hm-jnj',
      ticker: 'JNJ',
      type: 'BUY',
      quantity: 8,
      price: 155,
      date: '2026-01-15',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'hm-aapl',
      ticker: 'AAPL',
      type: 'BUY',
      quantity: 5,
      price: 220,
      date: '2026-01-20',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'hm-amzn',
      ticker: 'AMZN',
      type: 'BUY',
      quantity: 3,
      price: 200,
      date: '2026-01-22',
      commission: 0,
      currency: 'USD',
    },
  ];
  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');
  const heatmap = buildDividendYieldHeatmap(
    summary.positions,
    MOCK_COMPANIES,
    DEFAULT_DIVIDEND_TAX_CONFIG,
    1,
  );

  assert.equal(heatmap.items.length, 5);
  assert.equal(heatmap.payingCount, 4);
  assert.equal(heatmap.nonPayingCount, 1);

  // Ordine descrescătoare după randamentul curent: SNN.RO (7.48) -> TLV.RO (4.85) -> JNJ (3.18) -> AAPL (0.44) -> AMZN (null)
  assert.deepEqual(
    heatmap.items.map((i) => i.ticker),
    ['SNN.RO', 'TLV.RO', 'JNJ', 'AAPL', 'AMZN'],
  );

  assert.equal(heatmap.items[0].tier, 'very_high');
  assert.equal(heatmap.items[1].tier, 'high');
  assert.equal(heatmap.items[2].tier, 'moderate');
  assert.equal(heatmap.items[3].tier, 'low');
  assert.equal(heatmap.items[4].tier, 'none');
  assert.equal(heatmap.items[4].annualNetDisplay, 0);

  assert.equal(heatmap.topYieldAsset?.ticker, 'SNN.RO');
  assert.ok(heatmap.topIncomeAsset !== null);
  assert.ok(heatmap.weightedAvgYieldPercent > 0);

  const shareSum = heatmap.items.reduce((s, i) => s + i.incomeSharePercent, 0);
  assert.ok(Math.abs(shareSum - 100) <= 0.5);

  const empty = buildDividendYieldHeatmap([], MOCK_COMPANIES);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.weightedAvgYieldPercent, 0);
  assert.equal(empty.topYieldAsset, null);
});

test('buildHistoricalPatternDividendCalendar marchează ex-dividend și plăți pe baza tiparelor istorice și a datelor anunțate', () => {
  const txs: Transaction[] = [
    {
      id: 'cal-o',
      ticker: 'O',
      type: 'BUY',
      quantity: 20,
      price: 55,
      date: '2026-01-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'cal-tlv',
      ticker: 'TLV.RO',
      type: 'BUY',
      quantity: 40,
      price: 28,
      date: '2026-01-12',
      commission: 0,
      currency: 'RON',
    },
    {
      id: 'cal-amzn',
      ticker: 'AMZN',
      type: 'BUY',
      quantity: 2,
      price: 200,
      date: '2026-01-15',
      commission: 0,
      currency: 'USD',
    },
  ];

  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');
  const markers = buildHistoricalPatternDividendCalendar(
    summary.positions,
    MOCK_COMPANIES,
    'USD',
    DEFAULT_DIVIDEND_TAX_CONFIG,
    0,
    '2026-12-01',
    12,
  );

  // Nu conține companii fără dividend
  assert.ok(markers.every((m) => m.ticker !== 'AMZN'));

  // Păstrează datele anunțate explicit pentru O și TLV.RO
  const oAnnouncedEx = markers.find(
    (m) => m.ticker === 'O' && m.date === '2026-12-31' && m.type === 'ex_dividend',
  );
  assert.ok(oAnnouncedEx);
  assert.equal(oAnnouncedEx.confidence, 'anuntat');

  const oAnnouncedPay = markers.find(
    (m) => m.ticker === 'O' && m.date === '2027-01-15' && m.type === 'payment',
  );
  assert.ok(oAnnouncedPay);
  assert.equal(oAnnouncedPay.confidence, 'anuntat');

  // Proiectează din tiparul istoric lunile următoare ale lui O (ex. plăți în mai multe luni 2027)
  const oHistoricPays = markers.filter(
    (m) => m.ticker === 'O' && m.type === 'payment' && m.confidence === 'istoric',
  );
  assert.ok(oHistoricPays.length >= 10);

  const oHistoricEx = markers.filter(
    (m) => m.ticker === 'O' && m.type === 'ex_dividend' && m.confidence === 'istoric',
  );
  assert.ok(oHistoricEx.length >= 10);

  // TLV.RO plătește în iunie 2027 cu datele anunțate
  const tlvJune = markers.filter((m) => m.ticker === 'TLV.RO' && m.date.startsWith('2027-06'));
  assert.equal(tlvJune.length, 2);

  // Fără duplicate pe (date, type, ticker)
  const keys = new Set(markers.map((m) => `${m.date}|${m.type}|${m.ticker}`));
  assert.equal(keys.size, markers.length);

  // Sortat cronologic
  for (let i = 1; i < markers.length; i++) {
    assert.ok(markers[i].date >= markers[i - 1].date);
  }
});

test('simulatePortfolioHoldingsDrip calculează efectul de dobândă compusă pe deținerile curente reinvestite la prețurile de piață', () => {
  const txs: Transaction[] = [
    {
      id: 'pd-o',
      ticker: 'O',
      type: 'BUY',
      quantity: 20,
      price: 55,
      date: '2026-01-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'pd-jnj',
      ticker: 'JNJ',
      type: 'BUY',
      quantity: 10,
      price: 155,
      date: '2026-01-12',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'pd-amzn',
      ticker: 'AMZN',
      type: 'BUY',
      quantity: 3,
      price: 200,
      date: '2026-01-15',
      commission: 0,
      currency: 'USD',
    },
  ];

  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');

  // Cu taxe (net) la prețurile curente (0% apreciere preț / 0% creștere DPS)
  const netDrip = simulatePortfolioHoldingsDrip({
    positions: summary.positions,
    companiesByTicker: MOCK_COMPANIES,
    displayCurrency: 'USD',
    years: 10,
    taxConfig: DEFAULT_DIVIDEND_TAX_CONFIG,
    commissionPercent: 0,
    includeTaxesAndFees: true,
    annualPriceGrowthPercent: 0,
    annualDividendGrowthPercent: 0,
  });

  // Brut (fără taxe) produce compunere mai mare decât net
  const grossDrip = simulatePortfolioHoldingsDrip({
    positions: summary.positions,
    companiesByTicker: MOCK_COMPANIES,
    displayCurrency: 'USD',
    years: 10,
    taxConfig: DEFAULT_DIVIDEND_TAX_CONFIG,
    commissionPercent: 0,
    includeTaxesAndFees: false,
    annualPriceGrowthPercent: 0,
    annualDividendGrowthPercent: 0,
  });

  assert.equal(netDrip.yearlyRows.length, 10);
  assert.equal(netDrip.payingHoldingsCount, 2);
  assert.equal(netDrip.nonPayingHoldingsCount, 1);
  assert.ok(netDrip.finalWithDripValue > netDrip.finalWithoutDripValue);
  assert.ok(netDrip.dripCompoundBonusValue > 0);
  assert.ok(netDrip.finalAnnualDividendWithDrip > netDrip.initialAnnualDividend);
  assert.ok(grossDrip.dripCompoundBonusValue > netDrip.dripCompoundBonusValue);

  const oHolding = netDrip.holdings.find((h) => h.ticker === 'O');
  const amznHolding = netDrip.holdings.find((h) => h.ticker === 'AMZN');
  assert.ok(oHolding && oHolding.addedSharesFromDrip > 0);
  assert.ok(oHolding.finalSharesWithDrip > oHolding.initialShares);
  assert.ok(amznHolding && amznHolding.addedSharesFromDrip === 0);
  assert.equal(amznHolding.dripCompoundBonusDisplay, 0);

  // Portofoliu gol
  const emptyDrip = simulatePortfolioHoldingsDrip({
    positions: [],
    companiesByTicker: MOCK_COMPANIES,
    displayCurrency: 'USD',
    years: 5,
  });
  assert.equal(emptyDrip.holdings.length, 0);
  assert.equal(emptyDrip.initialPortfolioValue, 0);
  assert.equal(emptyDrip.dripCompoundBonusValue, 0);
});



