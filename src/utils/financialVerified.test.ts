/**
 * Teste automate cu cazuri verificate manual pas cu pas pentru calculele financiare:
 * - Portofoliu multi-monedă cu curs istoric vs. spot, comisioane și vânzare parțială
 * - Randament: Total, CAGR, TWR (eliminarea fluxurilor externe), XIRR (validare NPV = 0)
 * - Dividende: scor siguranță (standard și bănci fără FCF), impozit net configurabil,
 *   simulator DRIP, obiectiv venit pasiv, risc de tăiere și clasificare.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CompanyProfile, DividendTaxConfig, Transaction } from '../types/finance';
import {
  assessDividendCutRisk,
  calculateDividendSafety,
  calculateNetDividend,
  calculatePassiveIncomeGoal,
  classifyDividendProfile,
  simulateDrip,
} from './dividendCalc';
import { calculatePortfolioSummary } from './portfolioCalc';
import { calculateReturnMetrics, calculateTwr, calculateXirr } from './portfolioAnalytics';

function makeCompany(overrides: Partial<CompanyProfile> = {}): CompanyProfile {
  return {
    ticker: 'TEST',
    name: 'Test Corp',
    exchange: 'NASDAQ',
    country: 'SUA',
    sector: 'Tehnologie',
    currency: 'USD',
    currentPrice: 100,
    previousClose: 100,
    marketCapBillions: 10,
    week52Low: 80,
    week52High: 120,
    descriptionRo: 'Companie de test.',
    source: 'Test',
    lastUpdated: '2026-12-01T00:00:00Z',
    fundamentals: {
      pe: 20,
      pb: 3,
      ps: 4,
      peg: 1.4,
      evToEbitda: 12,
      roe: 20,
      roic: 15,
      netMargin: 22,
      debtToEquity: 0.9,
      freeCashFlow: 1.0,
    },
    dividend: {
      paysDividend: true,
      yieldPercent: 3.5,
      annualDividendPerShare: 3.5,
      payoutRatio: 50,
      fcfPayoutRatio: 55,
      cagr5Y: 6,
      consecutiveGrowthYears: 15,
      frequency: 'Trimestrial',
      nextExDate: '2026-11-10',
      nextPayDate: '2026-11-25',
      paymentMonths: [3, 6, 9, 12],
      history: [
        { exDate: '2023-11-10', payDate: '2023-11-25', amountPerShare: 3.1, currency: 'USD' },
        { exDate: '2024-11-10', payDate: '2024-11-25', amountPerShare: 3.3, currency: 'USD' },
        { exDate: '2025-11-10', payDate: '2025-11-25', amountPerShare: 3.4, currency: 'USD' },
        { exDate: '2026-11-10', payDate: '2026-11-25', amountPerShare: 3.5, currency: 'USD' },
      ],
    },
    financials: [
      { year: 2023, revenue: 1000, netIncome: 200, freeCashFlow: 220 },
      { year: 2024, revenue: 1120, netIncome: 230, freeCashFlow: 250 },
      { year: 2025, revenue: 1260, netIncome: 265, freeCashFlow: 280 },
    ],
    priceHistory: {
      '1L': [],
      '6L': [],
      '1A': [],
      '5A': [],
      MAX: [],
    },
    ...overrides,
  };
}

describe('Calcule portofoliu verificate manual (multi-monedă, cost ponderat, vânzare parțială)', () => {
  it('verifică exact costul mediu ponderat, impactul FX istoric vs spot și profitul după vânzare parțială', () => {
    /**
     * Calcul manual pas cu pas:
     * Companie: ACME.EU în EUR, preț curent = 120 EUR, dividend anual = 3.00 EUR/acțiune.
     * Monedă afișare: USD.
     * Ancore FX exacte:
     *  - 2024-06-01: 1 EUR = 1.07 USD
     *  - 2026-12-01 (și spot): 1 EUR = 1.08 USD
     *
     * Tranzacția 1 (2024-06-01): BUY 10 @ 99 EUR + comision 10 EUR = 1000 EUR
     *  - Cost istoric USD = 1000 * 1.07 = 1070.00 USD
     *  - Cost la spot USD = 1000 * 1.08 = 1080.00 USD
     *
     * Tranzacția 2 (2026-12-01): BUY 10 @ 108 EUR + comision 20 EUR = 1100 EUR
     *  - Cost istoric USD = 1100 * 1.08 = 1188.00 USD
     *  - Cost la spot USD = 1100 * 1.08 = 1188.00 USD
     *
     * Înainte de vânzare (20 acțiuni):
     *  - Cost total nativ = 2100 EUR (preț mediu = 105.00 EUR)
     *  - Cost istoric USD = 2258.00 USD
     *  - Cost spot USD = 2268.00 USD
     *
     * Tranzacția 3 (2026-12-02): SELL 5 acțiuni (25% din poziție -> rămân 75% = 15 acțiuni):
     *  - Cantitate rămasă = 15
     *  - Preț mediu nativ = (2100 * 0.75) / 15 = 105.00 EUR
     *  - Cost istoric USD = 2258 * 0.75 = 1693.50 USD
     *  - Cost spot USD = 2268 * 0.75 = 1701.00 USD
     *  - Impact FX = 1701.00 - 1693.50 = 7.50 USD
     *  - Valoare piață curentă = 15 * 120 * 1.08 = 1944.00 USD
     *  - Profit net nerealizat = 1944.00 - 1693.50 = 250.50 USD
     *  - Randament % = (250.50 / 1693.50) * 100 = 14.791851%
     *  - Dividend anual estimat = 15 * 3.00 * 1.08 = 48.60 USD
     */
    const acme = makeCompany({
      ticker: 'ACME.EU',
      currency: 'EUR',
      country: 'Germania',
      currentPrice: 120,
      dividend: {
        paysDividend: true,
        yieldPercent: 2.5,
        annualDividendPerShare: 3.0,
        payoutRatio: 40,
        fcfPayoutRatio: 42,
        cagr5Y: 5,
        consecutiveGrowthYears: 8,
        frequency: 'Anual',
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [5],
        history: [],
      },
    });

    const txs: Transaction[] = [
      {
        id: 't1',
        ticker: 'ACME.EU',
        type: 'BUY',
        quantity: 10,
        price: 99,
        commission: 10,
        date: '2024-06-01',
        currency: 'EUR',
      },
      {
        id: 't2',
        ticker: 'ACME.EU',
        type: 'BUY',
        quantity: 10,
        price: 108,
        commission: 20,
        date: '2026-12-01',
        currency: 'EUR',
      },
      {
        id: 't3',
        ticker: 'ACME.EU',
        type: 'SELL',
        quantity: 5,
        price: 118,
        commission: 0,
        date: '2026-12-02',
        currency: 'EUR',
      },
    ];

    const summary = calculatePortfolioSummary(txs, { 'ACME.EU': acme }, 'USD');
    assert.equal(summary.positions.length, 1);
    const pos = summary.positions[0];

    assert.equal(pos.quantity, 15);
    assert.ok(Math.abs(pos.avgBuyPriceNative - 105) < 0.01);
    assert.ok(Math.abs(pos.costBasisDisplay - 1693.5) < 0.01);
    assert.ok(pos.costBasisAtSpotDisplay !== undefined);
    assert.ok(Math.abs(pos.costBasisAtSpotDisplay - 1701.0) < 0.01);
    assert.ok(pos.fxImpactDisplay !== undefined);
    assert.ok(Math.abs(pos.fxImpactDisplay - 7.5) < 0.01);
    assert.ok(Math.abs(pos.marketValueDisplay - 1944.0) < 0.01);
    assert.ok(Math.abs(pos.profitLossDisplay - 250.5) < 0.01);
    assert.ok(Math.abs(pos.profitLossPercent - 14.79185) < 0.01);
    assert.ok(Math.abs(pos.estimatedAnnualDividendDisplay - 48.6) < 0.01);
    assert.ok(summary.totalFxImpactDisplay !== undefined);
    assert.ok(Math.abs(summary.totalFxImpactDisplay - 7.5) < 0.01);
  });
});

describe('Calcule randament verificate manual (CAGR, XIRR, TWR)', () => {
  it('verifică exact CAGR pe 2 ani (1000 -> 1440 = +20.00%/an)', () => {
    /**
     * 2024-12-01 -> 2026-12-01 = exact 730 zile = 2.00 ani.
     * CAGR = (1440 / 1000)^(1 / 2) - 1 = sqrt(1.44) - 1 = 1.20 - 1 = 20.00%.
     */
    const comp = makeCompany({ ticker: 'GROW', currentPrice: 144 });
    const txs: Transaction[] = [
      {
        id: 'g1',
        ticker: 'GROW',
        type: 'BUY',
        quantity: 10,
        price: 100,
        commission: 0,
        date: '2024-12-01',
        currency: 'USD',
      },
    ];
    const summary = calculatePortfolioSummary(txs, { GROW: comp }, 'USD');
    const metrics = calculateReturnMetrics(txs, summary, { GROW: comp }, '2026-12-01');

    assert.ok(Math.abs(metrics.totalReturnPercent - 44.0) < 0.01);
    assert.ok(metrics.cagrPercent !== null);
    assert.ok(Math.abs(metrics.cagrPercent - 20.0) < 0.01);
    assert.ok(metrics.xirrPercent !== null);
    assert.ok(Math.abs(metrics.xirrPercent - 20.0) < 0.01);
  });

  it('verifică exact XIRR pentru randament pozitiv (+15%), negativ (-20%) și fluxuri multiple prin NPV == 0', () => {
    // 1. Caz exact +15% pe 365 zile
    const xirrPos = calculateXirr([
      { date: '2025-12-01', amount: -1000 },
      { date: '2026-12-01', amount: 1150 },
    ]);
    assert.ok(xirrPos !== null);
    assert.ok(Math.abs(xirrPos - 15.0) < 0.001);

    // 2. Caz exact -20% pe 365 zile
    const xirrNeg = calculateXirr([
      { date: '2025-12-01', amount: -1000 },
      { date: '2026-12-01', amount: 800 },
    ]);
    assert.ok(xirrNeg !== null);
    assert.ok(Math.abs(xirrNeg - -20.0) < 0.001);

    // 3. Fluxuri eșalonate: verificăm matematic că NPV(r) = 0 la rata calculată
    const cashflows = [
      { date: '2025-01-01', amount: -1000 },
      { date: '2025-09-01', amount: -500 },
      { date: '2026-03-01', amount: 400 },
      { date: '2026-12-01', amount: 1420 },
    ];
    const computedPct = calculateXirr(cashflows);
    assert.ok(computedPct !== null);

    const r = computedPct / 100;
    const t0 = new Date(cashflows[0].date).getTime();
    const npv = cashflows.reduce((sum, cf) => {
      const years = (new Date(cf.date).getTime() - t0) / (365 * 86_400_000);
      return sum + cf.amount / Math.pow(1 + r, years);
    }, 0);
    assert.ok(Math.abs(npv) < 1e-4, `NPV rezidual prea mare: ${npv}`);
  });

  it('verifică exact TWR (32.00%) cu depunere intermediară fără distorsiunea capitalului nou', () => {
    /**
     * Calcul manual TWR:
     * - 2026-06-01: cumpăr 10 acțiuni @ 100 USD = 1000 USD.
     * - 2026-09-01: prețul urcă la 110 USD (+10%). Portofoliul înainte de depunere = 1100 USD.
     *   Sub-perioada 1 = 1100 / 1000 = 1.10.
     *   Depun capital nou și cumpăr 10 acțiuni @ 110 USD. Valoare după depunere = 2200 USD.
     * - 2026-12-01: prețul urcă la 132 USD (+20%). Valoare finală = 20 * 132 = 2640 USD.
     *   Sub-perioada 2 = 2640 / 2200 = 1.20.
     * - TWR = (1.10 * 1.20 - 1) * 100 = (1.32 - 1) * 100 = 32.00%.
     */
    const twrCompany = makeCompany({
      ticker: 'TWRCO',
      currentPrice: 132,
      priceHistory: {
        '1L': [],
        '6L': [],
        '1A': [
          { date: '2026-06-01', close: 100 },
          { date: '2026-09-01', close: 110 },
          { date: '2026-12-01', close: 132 },
        ],
        '5A': [],
        MAX: [],
      },
    });
    const txs: Transaction[] = [
      {
        id: 'twr1',
        ticker: 'TWRCO',
        type: 'BUY',
        quantity: 10,
        price: 100,
        commission: 0,
        date: '2026-06-01',
        currency: 'USD',
      },
      {
        id: 'twr2',
        ticker: 'TWRCO',
        type: 'BUY',
        quantity: 10,
        price: 110,
        commission: 0,
        date: '2026-09-01',
        currency: 'USD',
      },
    ];

    const twr = calculateTwr(txs, { TWRCO: twrCompany }, 'USD', 2640, '2026-12-01');
    assert.ok(twr !== null);
    assert.ok(Math.abs(twr - 32.0) < 0.01, `Așteptat 32.00%, primit ${twr}`);
  });
});

describe('Calcule dividende verificate manual (siguranță, net, DRIP, venit pasiv, risc)', () => {
  it('verifică exact scorul de siguranță pe 5 factori (86/100) și normalizarea pentru bănci (93/100)', () => {
    /**
     * Caz standard (toți 5 factorii prezenți):
     * - FCF Payout 50% (<=60) -> 30 / 30
     * - Earnings Payout 65% (56..78) -> 14 / 20
     * - Ani consecutivi 15 (10..24) -> 16 / 20
     * - Datorie/Capital 0.9x (0.61..1.3) -> 11 / 15
     * - Marjă netă 22% (>=20) -> 15 / 15
     * Total = 30 + 14 + 16 + 11 + 15 = 86 / 100 -> "Siguranță ridicată".
     */
    const standard = makeCompany({
      dividend: {
        paysDividend: true,
        yieldPercent: 3.5,
        annualDividendPerShare: 3.5,
        payoutRatio: 65,
        fcfPayoutRatio: 50,
        cagr5Y: 5,
        consecutiveGrowthYears: 15,
        frequency: 'Trimestrial',
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [3, 6, 9, 12],
        history: [],
      },
      fundamentals: {
        ...makeCompany().fundamentals,
        debtToEquity: 0.9,
        netMargin: 22,
      },
    });
    const resStandard = calculateDividendSafety(standard);
    assert.equal(resStandard.available, true);
    assert.equal(resStandard.totalScore, 86);
    assert.equal(resStandard.verdict, 'Siguranță ridicată');

    /**
     * Caz bancă (FCF Payout = null, D/E = null):
     * - Earnings Payout 45% (<=55) -> 20 / 20
     * - Ani consecutivi 12 (10..24) -> 16 / 20
     * - Marjă netă 25% (>=20) -> 15 / 15
     * Punctaj = 51 / 55 -> Math.round((51 / 55) * 100) = 93.
     */
    const bank = makeCompany({
      sector: 'Financiar',
      dividend: {
        paysDividend: true,
        yieldPercent: 5.0,
        annualDividendPerShare: 1.5,
        payoutRatio: 45,
        fcfPayoutRatio: null,
        cagr5Y: 8,
        consecutiveGrowthYears: 12,
        frequency: 'Anual',
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [6],
        history: [],
      },
      fundamentals: {
        ...makeCompany().fundamentals,
        debtToEquity: null,
        freeCashFlow: null,
        netMargin: 25,
      },
    });
    const resBank = calculateDividendSafety(bank);
    assert.equal(resBank.totalScore, 93);
  });

  it('verifică exact impozitul configurabil pe țară (Germania 26.38% și taxare dublă SUA + RO)', () => {
    // Germania: 1250 * 26.38% = 329.75 taxă -> 920.25 net
    const deNet = calculateNetDividend(1250, 'Germania');
    assert.equal(deNet.taxPercent, 26.38);
    assert.equal(deNet.taxAmount, 329.75);
    assert.equal(deNet.netAmount, 920.25);

    // Configurație editată de utilizator: SUA 10% la sursă + 2% în România = 12% total
    const customConfig: DividendTaxConfig = {
      SUA: { country: 'SUA', withholdingTaxPercent: 10, romaniaTaxPercent: 2 },
    };
    const usCustom = calculateNetDividend(1000, 'SUA', customConfig);
    assert.equal(usCustom.taxPercent, 12);
    assert.equal(usCustom.taxAmount, 120);
    assert.equal(usCustom.netAmount, 880);
  });

  it('verifică exact compunerea DRIP în Anul 1 și Anul 2', () => {
    /**
     * Calcul manual DRIP (preț constant 100, yield 4%, 0 contribuții lunare):
     * Inițial: 10.000 / 100 = 100 acțiuni, DPS = 4.00.
     * Anul 1:
     *  - Dividend încasat = 100 * 4 = 400.00
     *  - Acțiuni noi din DRIP = 400 / 100 = 4.00 -> total 104.00 acțiuni
     *  - Valoare cu DRIP = 104 * 100 = 10.400.00
     *  - Valoare fără DRIP = 100 * 100 + 400 = 10.400.00
     * Anul 2:
     *  - Dividend încasat cu DRIP = 104 * 4 = 416.00
     *  - Acțiuni noi = 416 / 100 = 4.16 -> total 108.16 acțiuni
     *  - Valoare cu DRIP = 108.16 * 100 = 10.816.00
     *  - Valoare fără DRIP = 100 * 100 + 400 + 400 = 10.800.00 (avans DRIP = +16.00)
     */
    const rows = simulateDrip({
      initialInvestment: 10000,
      monthlyContribution: 0,
      initialSharePrice: 100,
      dividendYieldPercent: 4,
      dividendGrowthPercent: 0,
      priceAppreciationPercent: 0,
      years: 5,
    });

    assert.equal(rows.length, 5);
    assert.equal(rows[0].annualDividendWithDrip, 400);
    assert.equal(rows[0].totalShares, 104);
    assert.equal(rows[0].withDripValue, 10400);
    assert.equal(rows[0].withoutDripValue, 10400);

    assert.equal(rows[1].annualDividendWithDrip, 416);
    assert.equal(rows[1].totalShares, 108.16);
    assert.equal(rows[1].withDripValue, 10816);
    assert.equal(rows[1].withoutDripValue, 10800);
  });

  it('verifică exact obiectivul de venit pasiv net și clasificarea capcană vs high-yield', () => {
    /**
     * Obiectiv: 3000 RON/lună net, impozit 10%, randament asumat 6%:
     * - Net anual = 3000 * 12 = 36.000 RON
     * - Brut anual = 36.000 / 0.90 = 40.000 RON
     * - Capital necesar = 40.000 / 0.06 = 666.666,67 RON
     */
    const goal = calculatePassiveIncomeGoal({
      monthlyNetTarget: 3000,
      goalCurrency: 'RON',
      assumedYieldPercent: 6,
      effectiveTaxPercent: 10,
      currentPortfolioValueDisplay: 100_000,
      currentAnnualNetDividendDisplay: 4500,
      currentPortfolioCurrency: 'RON',
    });

    assert.equal(goal.annualNetTarget, 36000);
    assert.equal(goal.annualGrossTarget, 40000);
    assert.equal(goal.requiredCapital, 666666.67);
    assert.equal(goal.additionalCapitalNeeded, 566666.67);

    // High yield sustenabil vs Yield Trap
    const sustainableHighYield = makeCompany({
      dividend: {
        paysDividend: true,
        yieldPercent: 4.8,
        annualDividendPerShare: 4.8,
        payoutRatio: 50,
        fcfPayoutRatio: 52,
        cagr5Y: 4,
        consecutiveGrowthYears: 8,
        frequency: 'Trimestrial',
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [3, 6, 9, 12],
        history: [
          { exDate: '2023-11-10', payDate: '2023-11-25', amountPerShare: 4.3, currency: 'USD' },
          { exDate: '2026-11-10', payDate: '2026-11-25', amountPerShare: 4.8, currency: 'USD' },
        ],
      },
      fundamentals: { ...makeCompany().fundamentals, debtToEquity: 0.5 },
    });
    assert.equal(assessDividendCutRisk(sustainableHighYield).riskLevel, 'scazut');
    assert.equal(classifyDividendProfile(sustainableHighYield).id, 'high_yield');

    const trap = makeCompany({
      dividend: {
        paysDividend: true,
        yieldPercent: 7.5,
        annualDividendPerShare: 7.5,
        payoutRatio: 92,
        fcfPayoutRatio: 96,
        cagr5Y: -4,
        consecutiveGrowthYears: 1,
        frequency: 'Semestrial',
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [6, 12],
        history: [
          { exDate: '2023-11-10', payDate: '2023-11-25', amountPerShare: 9.0, currency: 'USD' },
          { exDate: '2026-11-10', payDate: '2026-11-25', amountPerShare: 7.5, currency: 'USD' },
        ],
      },
      fundamentals: { ...makeCompany().fundamentals, debtToEquity: 2.2 },
      financials: [
        { year: 2023, revenue: 1200, netIncome: 150, freeCashFlow: 140 },
        { year: 2025, revenue: 950, netIncome: 80, freeCashFlow: 70 },
      ],
    });
    assert.equal(assessDividendCutRisk(trap).riskLevel, 'ridicat');
    assert.equal(classifyDividendProfile(trap).id, 'yield_trap');
  });
});
