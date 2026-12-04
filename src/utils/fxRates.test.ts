import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEED_TRANSACTIONS } from '../data/seedPortfolio';
import {
  convertCurrencyAtDate,
  describeFxSnapshotAtDate,
  getHistoricalFxRate,
} from './fxRates';
import { calculatePortfolioSummary } from './portfolioCalc';

test('getHistoricalFxRate și convertCurrencyAtDate folosesc cursul istoric la data tranzacției', () => {
  // EUR/USD în 2022-10 era 0.98 (paritate sub 1), iar în 2026-12 este 1.08
  const eurUsd2022 = getHistoricalFxRate('EUR', 'USD', '2022-10-01');
  const eurUsdSpot = getHistoricalFxRate('EUR', 'USD');

  assert.ok(Math.abs(eurUsd2022 - 0.98) < 0.01);
  assert.equal(eurUsdSpot, 1.08);
  assert.notEqual(eurUsd2022, eurUsdSpot);

  const usdAt2022 = convertCurrencyAtDate(1000, 'EUR', 'USD', '2022-10-01');
  assert.ok(Math.abs(usdAt2022 - 980) < 5);

  // Aceeași monedă -> 1:1 indiferent de dată
  assert.equal(convertCurrencyAtDate(500, 'RON', 'RON', '2023-06-01'), 500);
});

test('calculatePortfolioSummary calculează costBasisDisplay la cursul istoric și fxImpactDisplay față de spot', () => {
  const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
  const asml = summary.positions.find((p) => p.ticker === 'ASML');
  assert.ok(asml);
  assert.ok(typeof asml.costBasisAtSpotDisplay === 'number');
  assert.ok(typeof asml.fxImpactDisplay === 'number');
  // ASML cumpărat în EUR pe 2026-01-16 (EUR/USD ~1.055 vs spot 1.08) -> cost istoric < cost la curs spot
  assert.ok(asml.costBasisDisplay < (asml.costBasisAtSpotDisplay ?? 0));

  const snap = describeFxSnapshotAtDate('2026-01-16');
  assert.equal(snap.isHistorical, true);
  assert.ok(snap.eurToRon > 4.9 && snap.eurToRon < 5.1);
});
