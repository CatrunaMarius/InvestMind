import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { Transaction } from '../types/finance';
import {
  BROKER_PRESETS,
  buildDefaultColumnMapping,
  buildImportCandidates,
  detectBrokerFromHeaders,
  parseBrokerDate,
  parseCsvText,
  parseLocaleNumber,
  parseSpreadsheetBuffer,
} from './brokerImport';

test('parseCsvText și detectBrokerFromHeaders recunosc corect exporturile Tradeville (;) și Trading212 (,)', () => {
  const tvTable = parseCsvText(BROKER_PRESETS.tradeville.sampleCsv);
  assert.equal(tvTable.detectedDelimiter, ';');
  assert.equal(detectBrokerFromHeaders(tvTable.headers), 'tradeville');

  const t212Table = parseCsvText(BROKER_PRESETS.trading212.sampleCsv);
  assert.equal(t212Table.detectedDelimiter, ',');
  assert.equal(detectBrokerFromHeaders(t212Table.headers), 'trading212');
});

test('parseLocaleNumber și parseBrokerDate gestionează formate europene și seriale Excel', () => {
  assert.equal(parseLocaleNumber('1.234,56'), 1234.56);
  assert.equal(parseLocaleNumber('27,80'), 27.8);
  assert.equal(parseLocaleNumber('-1,25'), -1.25);

  assert.equal(parseBrokerDate('14.04.2026'), '2026-04-14');
  assert.equal(parseBrokerDate('2026-03-10 15:42:10'), '2026-03-10');
  assert.equal(parseBrokerDate('46050'), '2026-01-28');
});

test('buildImportCandidates normalizează simbolurile și detectează duplicatele față de portofoliu și din fișier', () => {
  const existing: Transaction[] = [
    {
      id: 'ex-1',
      ticker: 'TLV.RO',
      type: 'BUY',
      quantity: 120,
      price: 27.8,
      date: '2026-04-14',
      commission: 14.35,
      currency: 'RON',
    },
  ];

  const csvWithDup = `${BROKER_PRESETS.tradeville.sampleCsv}\n22.05.2026;SNN;Cumparare;45;43,90;8,50;RON;Duplicat in fisier`;
  const table = parseCsvText(csvWithDup);
  const mapping = buildDefaultColumnMapping(table.headers, 'tradeville');
  const candidates = buildImportCandidates(table.rows, mapping, {
    brokerId: 'tradeville',
    defaultCurrency: 'RON',
    existingTransactions: existing,
  });

  assert.equal(candidates.length, 3);
  // Primul rând există deja în portofoliu
  assert.equal(candidates[0].transaction?.ticker, 'TLV.RO');
  assert.equal(candidates[0].isDuplicate, true);
  assert.equal(candidates[0].selected, false);
  assert.match(candidates[0].duplicateReason || '', /Există deja/i);

  // Al doilea rând (SNN -> SNN.RO) este unic și selectat
  assert.equal(candidates[1].transaction?.ticker, 'SNN.RO');
  assert.equal(candidates[1].isDuplicate, false);
  assert.equal(candidates[1].selected, true);

  // Al treilea rând este duplicat intra-fișier
  assert.equal(candidates[2].isDuplicate, true);
  assert.equal(candidates[2].selected, false);
  assert.match(candidates[2].duplicateReason || '', /același fișier/i);
});

test('parseSpreadsheetBuffer parsează un workbook Excel (.xlsx) real în memorie', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Symbol', 'Date/Time', 'Buy/Sell', 'Quantity', 'T. Price', 'Comm/Fee', 'Currency'],
    ['AAPL', '2026-02-18 10:15:00', 'BUY', 5, 214.25, -1.0, 'USD'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Trades');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseSpreadsheetBuffer(buf, 'ibkr-export.xlsx');
  assert.equal(detectBrokerFromHeaders(parsed.headers), 'ibkr');
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].Symbol, 'AAPL');
});

test('buildImportCandidates parsează scindări (SPLIT) și acțiuni gratuite (STOCK_DIVIDEND) chiar și cu preț 0', () => {
  const csvCorporateActions = [
    'Data;Simbol;Operatiune;Cantitate;Pret;Comision;Moneda;Observatii',
    '15.06.2026;NVDA;Split;10;0;0;USD;Scindare 10:1',
    '20.07.2026;TLV;Actiuni gratuite;25;0;0;RON;Capitalizare rezerve',
  ].join('\n');
  const table = parseCsvText(csvCorporateActions);
  const mapping = buildDefaultColumnMapping(table.headers, 'tradeville');
  const candidates = buildImportCandidates(table.rows, mapping, {
    brokerId: 'tradeville',
    defaultCurrency: 'RON',
    existingTransactions: [],
    portfolioId: 'pf-dividende',
  });

  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].error, null);
  assert.equal(candidates[0].transaction?.type, 'SPLIT');
  assert.equal(candidates[0].transaction?.splitRatio, 10);
  assert.equal(candidates[0].transaction?.price, 0);
  assert.equal(candidates[0].transaction?.portfolioId, 'pf-dividende');

  assert.equal(candidates[1].error, null);
  assert.equal(candidates[1].transaction?.type, 'STOCK_DIVIDEND');
  assert.equal(candidates[1].transaction?.ticker, 'TLV.RO');
  assert.equal(candidates[1].transaction?.quantity, 25);
  assert.equal(candidates[1].transaction?.price, 0);
});
