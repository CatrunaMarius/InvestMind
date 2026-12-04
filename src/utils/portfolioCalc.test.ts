import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import {
  calculatePortfolioSummary,
  convertCurrency,
  filterTransactionsByPortfolio,
  simulateWhatIfAddPosition,
  validateTransactionInput,
} from './portfolioCalc';
import type { Transaction } from '../types/finance';

test('validateTransactionInput respinge date invalide și acceptă tranzacții BUY/SELL, SPLIT și STOCK_DIVIDEND', () => {
  const invalid = validateTransactionInput({
    ticker: '',
    quantity: 0,
    price: -10,
    date: 'invalid',
    commission: -1,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.ticker);
  assert.ok(invalid.errors.quantity);
  assert.ok(invalid.errors.price);
  assert.ok(invalid.errors.commission);
  assert.ok(invalid.errors.date);

  const valid = validateTransactionInput({
    ticker: 'AAPL',
    quantity: 5,
    price: 200,
    date: '2026-01-15',
    commission: 1.5,
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});

  const validSplit = validateTransactionInput({
    ticker: 'AAPL',
    type: 'SPLIT',
    quantity: 4,
    splitRatio: 4,
    price: 0,
    date: '2026-07-01',
    commission: 0,
  });
  assert.equal(validSplit.valid, true);

  const invalidSplit = validateTransactionInput({
    ticker: 'AAPL',
    type: 'SPLIT',
    quantity: 0,
    splitRatio: 0,
    price: 0,
    date: '2026-07-01',
    commission: 0,
  });
  assert.equal(invalidSplit.valid, false);
  assert.ok(invalidSplit.errors.quantity);

  const validStockDiv = validateTransactionInput({
    ticker: 'TLV.RO',
    type: 'STOCK_DIVIDEND',
    quantity: 15,
    price: 0,
    date: '2026-07-15',
    commission: 0,
  });
  assert.equal(validStockDiv.valid, true);
});

test('calculatePortfolioSummary agregă corect prețul mediu, profitul/pierderea și ponderea', () => {
  const txs: Transaction[] = [
    {
      id: 't1',
      ticker: 'AAPL',
      type: 'BUY',
      quantity: 10,
      price: 180,
      date: '2025-01-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 't2',
      ticker: 'AAPL',
      type: 'BUY',
      quantity: 10,
      price: 200,
      date: '2025-06-10',
      commission: 20,
      currency: 'USD',
    },
  ];

  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');
  assert.equal(summary.positions.length, 1);
  const pos = summary.positions[0];
  assert.equal(pos.quantity, 20);
  // (1800 + 2020) / 20 = 191 USD
  assert.equal(Number(pos.avgBuyPriceNative.toFixed(2)), 191);
  assert.equal(Number(pos.weightPercent.toFixed(2)), 100);

  const expectedMarket = 20 * MOCK_COMPANIES.AAPL.currentPrice;
  assert.equal(Number(pos.marketValueDisplay.toFixed(2)), Number(expectedMarket.toFixed(2)));
  assert.equal(Number(pos.profitLossDisplay.toFixed(2)), Number((expectedMarket - 3820).toFixed(2)));
});

test('calculatePortfolioSummary aplică corect SPLIT (4:1) și STOCK_DIVIDEND păstrând costul total', () => {
  const txs: Transaction[] = [
    {
      id: 'sp1',
      ticker: 'AAPL',
      type: 'BUY',
      quantity: 10,
      price: 200,
      date: '2026-01-10',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'sp2',
      ticker: 'AAPL',
      type: 'SPLIT',
      quantity: 4,
      splitRatio: 4,
      price: 0,
      date: '2026-06-01',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'sd1',
      ticker: 'TLV.RO',
      type: 'BUY',
      quantity: 100,
      price: 26,
      date: '2026-02-01',
      commission: 0,
      currency: 'RON',
    },
    {
      id: 'sd2',
      ticker: 'TLV.RO',
      type: 'STOCK_DIVIDEND',
      quantity: 10,
      price: 0,
      date: '2026-08-01',
      commission: 0,
      currency: 'RON',
    },
  ];

  const summary = calculatePortfolioSummary(txs, MOCK_COMPANIES, 'USD');
  const aapl = summary.positions.find((p) => p.ticker === 'AAPL');
  const tlv = summary.positions.find((p) => p.ticker === 'TLV.RO');
  assert.ok(aapl && tlv);

  assert.equal(aapl.quantity, 40);
  assert.equal(Number(aapl.avgBuyPriceNative.toFixed(2)), 50);
  assert.equal(Number(aapl.costBasisDisplay.toFixed(2)), 2000);

  assert.equal(tlv.quantity, 110);
  assert.equal(Number(tlv.avgBuyPriceNative.toFixed(4)), Number((2600 / 110).toFixed(4)));
  assert.ok((tlv.yieldOnCostPercent ?? 0) > 0);
  assert.ok((summary.byAssetType ?? []).length >= 1);
});

test('filterTransactionsByPortfolio și simulateWhatIfAddPosition funcționează corect pe multi-portofolii', () => {
  const txs: Transaction[] = [
    {
      id: 'p1',
      portfolioId: 'pf-dividende',
      ticker: 'KO',
      type: 'BUY',
      quantity: 20,
      price: 60,
      date: '2026-01-15',
      commission: 0,
      currency: 'USD',
    },
    {
      id: 'p2',
      portfolioId: 'pf-crestere',
      ticker: 'AMZN',
      type: 'BUY',
      quantity: 5,
      price: 190,
      date: '2026-02-10',
      commission: 0,
      currency: 'USD',
    },
  ];

  assert.equal(filterTransactionsByPortfolio(txs, 'ALL').length, 2);
  assert.equal(filterTransactionsByPortfolio(txs, 'pf-dividende').length, 1);
  assert.equal(filterTransactionsByPortfolio(txs, 'pf-crestere')[0].ticker, 'AMZN');

  const sim = simulateWhatIfAddPosition({
    transactions: filterTransactionsByPortfolio(txs, 'pf-dividende'),
    companiesByTicker: MOCK_COMPANIES,
    displayCurrency: 'USD',
    ticker: 'O',
    addedShares: 100,
    monthlyIncomeGoalNet: 200,
    goalCurrency: 'USD',
    thresholds: { maxCompanyPercent: 25, maxSectorPercent: 35, maxCountryPercent: 60 },
  });
  assert.ok(sim);
  assert.ok(sim.after.totalValue > sim.before.totalValue);
  assert.ok(sim.after.annualNetDividend > sim.before.annualNetDividend);
  assert.ok(sim.after.monthlyNetDividend > sim.before.monthlyNetDividend);
  assert.ok(
    sim.after.goalProgressPercent !== null &&
      sim.before.goalProgressPercent !== null &&
      sim.after.goalProgressPercent > sim.before.goalProgressPercent,
  );
  assert.ok(sim.after.byAssetType.length >= 1);
});

test('convertCurrency convertește consistent între USD, EUR și RON', () => {
  const usdToEur = convertCurrency(108, 'USD', 'EUR');
  assert.equal(Number(usdToEur.toFixed(2)), 100);
  const same = convertCurrency(250, 'RON', 'RON');
  assert.equal(same, 250);
});
