import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { evaluatePriceAlerts, validatePriceAlertInput } from './priceAlerts';
import type { PriceAlert } from '../types/finance';

test('validatePriceAlertInput respinge valori invalide și acceptă praguri valide', () => {
  const invalid = validatePriceAlertInput({
    ticker: '',
    condition: 'BELOW',
    targetPrice: -10,
    currency: 'USD',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.ticker);
  assert.ok(invalid.errors.targetPrice);

  const valid = validatePriceAlertInput({
    ticker: 'aapl',
    condition: 'ABOVE',
    targetPrice: 235,
    currency: 'USD',
  });
  assert.equal(valid.valid, true);
});

test('evaluatePriceAlerts detectează alertele declanșate și calculează distanța procentuală', () => {
  const alerts: PriceAlert[] = [
    {
      id: 'a1',
      ticker: 'AAPL', // currentPrice = 229.4 USD
      condition: 'ABOVE',
      targetPrice: 225,
      currency: 'USD',
      active: true,
      createdAt: '2026-12-01T10:00:00Z',
      acknowledgedAt: null,
    },
    {
      id: 'a2',
      ticker: 'AAPL',
      condition: 'BELOW',
      targetPrice: 200,
      currency: 'USD',
      active: true,
      createdAt: '2026-12-01T10:05:00Z',
      acknowledgedAt: null,
    },
    {
      id: 'a3',
      ticker: 'MSFT', // currentPrice = 432.8 USD
      condition: 'ABOVE',
      targetPrice: 430,
      currency: 'USD',
      active: false, // dezactivată
      createdAt: '2026-12-01T10:10:00Z',
      acknowledgedAt: null,
    },
  ];

  const evaluated = evaluatePriceAlerts(alerts, MOCK_COMPANIES);
  const a1 = evaluated.find((e) => e.alert.id === 'a1');
  const a2 = evaluated.find((e) => e.alert.id === 'a2');
  const a3 = evaluated.find((e) => e.alert.id === 'a3');

  assert.equal(a1?.isTriggered, true);
  assert.equal(a1?.isUnreadNotification, true);
  assert.equal(a2?.isTriggered, false);
  assert.equal(a2?.isUnreadNotification, false);
  assert.equal(a3?.isTriggered, false);
});

test('evaluatePriceAlerts suportă variație zilnică, dividend anunțat, raport financiar și abatere alocare', () => {
  const summary = {
    displayCurrency: 'USD' as const,
    totalValue: 10000,
    totalInvested: 8000,
    totalProfitLoss: 2000,
    totalProfitLossPercent: 25,
    estimatedAnnualDividend: 100,
    portfolioDividendYield: 1,
    positions: [
      {
        ticker: 'AAPL',
        companyName: 'Apple Inc.',
        sector: 'Tehnologie',
        country: 'SUA',
        nativeCurrency: 'USD' as const,
        quantity: 20,
        avgBuyPriceNative: 180,
        currentPriceNative: 229.4,
        costBasisDisplay: 4000,
        marketValueDisplay: 4500,
        profitLossDisplay: 500,
        profitLossPercent: 12.5,
        weightPercent: 45,
        estimatedAnnualDividendDisplay: 20,
      },
    ],
    byCompany: [],
    bySector: [],
    byCountry: [],
    history: [],
  };

  const extendedAlerts: PriceAlert[] = [
    {
      id: 'ext-daily',
      ticker: 'ASML', // 698.5 vs 689.2 => +1.35%
      condition: 'DAILY_CHANGE',
      targetPrice: 1.0,
      currency: 'EUR',
      active: true,
      createdAt: '2026-12-01T10:00:00Z',
      acknowledgedAt: null,
    },
    {
      id: 'ext-div',
      ticker: 'O', // nextExDate = 2026-12-31 => 30 zile de la 2026-12-01
      condition: 'DIVIDEND_ANNOUNCED',
      targetPrice: 35,
      currency: 'USD',
      active: true,
      createdAt: '2026-12-01T10:00:00Z',
      acknowledgedAt: null,
    },
    {
      id: 'ext-earn',
      ticker: 'SNN.RO', // nextEarningsDate = 2026-12-14 => 13 zile
      condition: 'EARNINGS_UPCOMING',
      targetPrice: 21,
      currency: 'RON',
      active: true,
      createdAt: '2026-12-01T10:00:00Z',
      acknowledgedAt: null,
    },
    {
      id: 'ext-drift',
      ticker: 'AAPL', // actual 45% vs target 25% => +20pp
      condition: 'ALLOCATION_DRIFT',
      targetPrice: 5,
      currency: 'USD',
      active: true,
      createdAt: '2026-12-01T10:00:00Z',
      acknowledgedAt: null,
    },
  ];

  const evaluated = evaluatePriceAlerts(extendedAlerts, MOCK_COMPANIES, {
    referenceDate: '2026-12-01',
    portfolioSummary: summary,
    rebalanceTargets: { AAPL: 25 },
  });

  assert.equal(evaluated.length, 4);
  for (const item of evaluated) {
    assert.equal(item.isTriggered, true, `Expected ${item.alert.id} to trigger`);
  }
});
