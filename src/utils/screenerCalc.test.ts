import test from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../data/seekingAlphaData';
import {
  computeLatestRevenueGrowthPercent,
  DEFAULT_SCREENER_FILTERS,
  DIVIDEND_SCREENER_PRESET,
  runScreener,
} from './screenerCalc';

test('computeLatestRevenueGrowthPercent calculează creșterea YoY din situațiile financiare', () => {
  const msftGrowth = computeLatestRevenueGrowthPercent(MOCK_COMPANIES.MSFT);
  assert.ok(msftGrowth !== null && msftGrowth > 10);
});

test('runScreener filtrează corect după P/E, randament dividend, datorie, sector și Watchlist', () => {
  const lowPeDividend = runScreener(Object.values(MOCK_COMPANIES), {
    ...DEFAULT_SCREENER_FILTERS,
    peMax: '20',
    dividendYieldMin: '3',
    debtToEquityMax: '1',
    onlyDividendPayers: true,
  });
  const tickers = lowPeDividend.map((r) => r.company.ticker);
  assert.ok(tickers.includes('JNJ'));
  assert.ok(tickers.includes('SNN.RO'));
  assert.ok(!tickers.includes('AMZN'));
  assert.ok(!tickers.includes('AAPL'));

  const techWatchlist = runScreener(
    Object.values(MOCK_COMPANIES),
    {
      ...DEFAULT_SCREENER_FILTERS,
      onlyWatchlist: true,
    },
    { watchlistTickers: new Set(['KO', 'AMZN']) },
  );
  assert.equal(techWatchlist.length, 2);
});

test('runScreener suportă filtrele pentru ETF-uri, ani consecutivi de creștere, payout maxim, status dividend și presetul Dividende', () => {
  const etfs = runScreener(Object.values(MOCK_COMPANIES), {
    ...DEFAULT_SCREENER_FILTERS,
    assetType: 'ETF',
  });
  assert.deepEqual(
    etfs.map((r) => r.company.ticker).sort(),
    ['SCHD', 'VWCE.DE'],
  );

  const dividendPresetRows = runScreener(
    Object.values(MOCK_COMPANIES),
    DIVIDEND_SCREENER_PRESET,
    { supplementsByTicker: SEEKING_ALPHA_SUPPLEMENTS },
  );
  const presetTickers = dividendPresetRows.map((r) => r.company.ticker);
  assert.ok(presetTickers.includes('JNJ'));
  assert.ok(presetTickers.includes('KO'));
  assert.ok(!presetTickers.includes('AMZN'));

  const cutOrSuspended = runScreener(
    Object.values(MOCK_COMPANIES),
    {
      ...DEFAULT_SCREENER_FILTERS,
      dividendChangeStatus: 'taiat_suspendat',
    },
    { supplementsByTicker: SEEKING_ALPHA_SUPPLEMENTS },
  );
  assert.ok(cutOrSuspended.some((r) => r.company.ticker === 'SNN.RO'));
});
