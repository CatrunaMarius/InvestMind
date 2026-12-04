import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import type { CompanyProfile, DecisionJournalEntry, Transaction } from '../types/finance';
import {
  addMonthsIso,
  evaluateDecisionJournal,
  lookupCompanyPriceAtDate,
} from './decisionJournalCalc';

function makeFlatCompany(
  ticker: string,
  currentPrice: number,
  points: Array<{ date: string; close: number }>,
): CompanyProfile {
  return {
    ...MOCK_COMPANIES.AAPL,
    ticker,
    name: `${ticker} Corp`,
    currentPrice,
    week52High: Math.max(currentPrice, ...points.map((p) => p.close)) * 1.02,
    week52Low: Math.min(currentPrice, ...points.map((p) => p.close)) * 0.9,
    priceHistory: {
      '1L': points.slice(-2),
      '6L': points.slice(-3),
      '1A': points,
      '5A': points,
      MAX: points,
    },
  };
}

describe('decisionJournalCalc - orizonturi 3/6/12 luni și detecție tipare comportamentale', () => {
  it('addMonthsIso calculează corect +3, +6 și +12 luni inclusiv la final de lună', () => {
    assert.equal(addMonthsIso('2025-03-14', 3), '2025-06-14');
    assert.equal(addMonthsIso('2025-03-14', 6), '2025-09-14');
    assert.equal(addMonthsIso('2025-03-14', 12), '2026-03-14');
    assert.equal(addMonthsIso('2026-01-31', 1), '2026-02-28');
  });

  it('lookupCompanyPriceAtDate interpolează din seria istorică și nu inventează date din viitor', () => {
    const comp = makeFlatCompany('TEST', 140, [
      { date: '2025-01-01', close: 100 },
      { date: '2025-07-01', close: 120 },
      { date: '2026-01-01', close: 140 },
    ]);

    assert.equal(lookupCompanyPriceAtDate(comp, '2025-01-01', '2026-12-01'), 100);
    assert.equal(lookupCompanyPriceAtDate(comp, '2025-07-01', '2026-12-01'), 120);
    // Data în viitor față de referenceDate => null (nu inventăm)
    assert.equal(lookupCompanyPriceAtDate(comp, '2027-01-01', '2026-12-01'), null);
    // Data înaintea istoricului => null
    assert.equal(lookupCompanyPriceAtDate(comp, '2024-01-01', '2026-12-01'), null);
  });

  it('evaluează check-pointurile 3/6/12 luni și detectează vânzarea din panică, FOMO și excesul de încredere', () => {
    const companies: Record<string, CompanyProfile> = {
      PANIC: makeFlatCompany('PANIC', 135, [
        { date: '2025-01-01', close: 120 },
        { date: '2025-04-01', close: 95 },
        { date: '2025-07-01', close: 112 },
        { date: '2025-10-01', close: 125 },
        { date: '2026-04-01', close: 135 },
      ]),
      HYPE: makeFlatCompany('HYPE', 82, [
        { date: '2025-06-01', close: 100 },
        { date: '2025-09-01', close: 90 },
        { date: '2025-12-01', close: 84 },
        { date: '2026-06-01', close: 82 },
      ]),
      EGO: makeFlatCompany('EGO', 108, [
        { date: '2025-05-01', close: 100 },
        { date: '2025-08-01', close: 104 },
        { date: '2025-11-01', close: 106 },
        { date: '2026-05-01', close: 108 },
      ]),
      CALM: makeFlatCompany('CALM', 124, [
        { date: '2025-05-01', close: 100 },
        { date: '2025-08-01', close: 107 },
        { date: '2025-11-01', close: 115 },
        { date: '2026-05-01', close: 124 },
      ]),
    };

    const txs: Transaction[] = [
      {
        id: 'tx-panic',
        ticker: 'PANIC',
        type: 'SELL',
        quantity: 10,
        price: 95,
        date: '2025-04-01',
        commission: 1,
        currency: 'USD',
      },
      {
        id: 'tx-fomo',
        ticker: 'HYPE',
        type: 'BUY',
        quantity: 5,
        price: 100,
        date: '2025-06-01',
        commission: 1,
        currency: 'USD',
      },
      {
        id: 'tx-ego',
        ticker: 'EGO',
        type: 'BUY',
        quantity: 10,
        price: 100,
        date: '2025-05-01',
        commission: 1,
        currency: 'USD',
      },
      {
        id: 'tx-calm',
        ticker: 'CALM',
        type: 'BUY',
        quantity: 10,
        price: 100,
        date: '2025-05-01',
        commission: 1,
        currency: 'USD',
      },
    ];

    const entries: Record<string, DecisionJournalEntry> = {
      'tx-panic': {
        transactionId: 'tx-panic',
        reason: 'Scădere bruscă și știri alarmiste',
        targetPrice: 80,
        targetCurrency: 'USD',
        risks: 'Revenire rapidă dacă panica trece',
        emotion: 'panica',
        updatedAt: '2025-04-01T10:00:00Z',
      },
      'tx-fomo': {
        transactionId: 'tx-fomo',
        reason: 'Toată lumea cumpăra după raliu',
        targetPrice: 130,
        targetCurrency: 'USD',
        risks: 'Evaluare întinsă',
        emotion: 'fomo',
        updatedAt: '2025-06-01T10:00:00Z',
      },
      'tx-ego': {
        transactionId: 'tx-ego',
        reason: 'Sunt sigur că se dublează rapid',
        targetPrice: 180, // +80% țintă nerealistă
        targetCurrency: 'USD',
        risks: 'Competiție',
        emotion: 'incredere_ridicata',
        updatedAt: '2025-05-01T10:00:00Z',
      },
      'tx-calm': {
        transactionId: 'tx-calm',
        reason: 'Marjă operațională în expansiune și bilanț curat',
        targetPrice: 120,
        targetCurrency: 'USD',
        risks: 'Încetinire temporară a cererii',
        emotion: 'calm_analitic',
        updatedAt: '2025-05-01T10:00:00Z',
      },
    };

    const summary = evaluateDecisionJournal(txs, entries, companies, {
      asOfDate: '2026-12-01',
    });

    assert.equal(summary.totalTransactions, 4);
    assert.equal(summary.documentedCount, 4);
    assert.equal(summary.documentationRatePercent, 100);

    const patternTypes = summary.patterns.map((p) => p.type);
    assert.ok(patternTypes.includes('panic_selling'));
    assert.ok(patternTypes.includes('fomo_chasing'));
    assert.ok(patternTypes.includes('overconfidence'));
    assert.ok(patternTypes.includes('disciplined_patience'));

    const panicReview = summary.reviews.find((r) => r.transaction.id === 'tx-panic')!;
    assert.ok(panicReview.detectedPatterns.includes('panic_selling'));
    // După vânzarea la 95, prețul la 12M a fost 135 => checkpoint 12M infirmat
    assert.equal(panicReview.checkpoints[2].months, 12);
    assert.equal(panicReview.checkpoints[2].outcomeStatus, 'infirmat');

    const calmReview = summary.reviews.find((r) => r.transaction.id === 'tx-calm')!;
    assert.ok(calmReview.detectedPatterns.includes('disciplined_patience'));
    assert.equal(calmReview.checkpoints[2].outcomeStatus, 'confirmat');
    assert.ok(
      (summary.avgCalmReturnPercent ?? 0) > (summary.avgEmotionalReturnPercent ?? 0),
    );

    const calmStat = summary.emotionStats.find((s) => s.emotion === 'calm_analitic')!;
    assert.equal(
      Number((summary.avgCalmReturnPercent ?? 0).toFixed(2)),
      Number((calmStat.avgDecisionReturnPercent ?? 0).toFixed(2)),
    );

    const fomoReview = summary.reviews.find((r) => r.transaction.id === 'tx-fomo')!;
    assert.ok(fomoReview.checkpoints[0].noteRo.includes('sub intrare'));
  });

  it('marchează orizonturile viitoare ca in_asteptare pentru tranzacții recente', () => {
    const txs: Transaction[] = [
      {
        id: 'tx-recent',
        ticker: 'AAPL',
        type: 'BUY',
        quantity: 2,
        price: 225,
        date: '2026-10-15',
        commission: 0,
        currency: 'USD',
      },
    ];
    const summary = evaluateDecisionJournal(txs, {}, MOCK_COMPANIES, {
      asOfDate: '2026-12-01',
    });

    const rev = summary.reviews[0];
    assert.equal(rev.entry, null);
    assert.equal(rev.checkpoints[0].reached, false);
    assert.equal(rev.checkpoints[0].outcomeStatus, 'in_asteptare');
    assert.equal(rev.checkpoints[1].reached, false);
    assert.equal(rev.checkpoints[2].reached, false);
  });
});
