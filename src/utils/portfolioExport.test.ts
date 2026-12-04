import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MOCK_COMPANIES } from '../data/mockCompanies';
import { SEED_TRANSACTIONS } from '../data/seedPortfolio';
import { calculatePortfolioSummary } from './portfolioCalc';
import {
  buildExportFilename,
  buildPortfolioCsv,
  escapeCsvField,
} from './portfolioExport';
import { buildPortfolioPdfDocument } from './pdfExport';

describe('portfolioExport - CSV compatibil Excel', () => {
  it('escapeCsvField citează corect separatorii, ghilimelele și liniile noi', () => {
    assert.equal(escapeCsvField('Apple Inc.'), 'Apple Inc.');
    assert.equal(escapeCsvField('Apple, Inc.'), '"Apple, Inc."');
    assert.equal(escapeCsvField('Text cu "ghilimele"'), '"Text cu ""ghilimele"""');
    assert.equal(escapeCsvField('Linia 1\nLinia 2'), '"Linia 1\nLinia 2"');
    assert.equal(escapeCsvField(null), '');
  });

  it('buildPortfolioCsv include UTF-8 BOM, antetele în română, pozițiile și alocările', () => {
    const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
    const csv = buildPortfolioCsv(summary, {
      generatedAt: '2026-12-01T12:00:00Z',
      dataSource: 'Date Simulate (yfinance)',
    });

    assert.ok(csv.startsWith('\uFEFF'), 'CSV-ul trebuie să înceapă cu UTF-8 BOM pentru Excel');
    assert.ok(csv.includes('Raport Portofoliu InvestMind'));
    assert.ok(csv.includes('Valoare totală (USD)'));
    assert.ok(csv.includes('Simbol,Companie,Sector,Țară'));
    assert.ok(csv.includes('AAPL,Apple Inc.'));
    assert.ok(csv.includes('Categorie alocare,Segment,Valoare (USD),Pondere (%)'));
    assert.ok(csv.includes('Sector,Tehnologie'));
    assert.ok(csv.includes('Țară,România'));
  });

  it('buildPortfolioCsv suportă și separator punct-virgulă pentru Excel regional', () => {
    const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'RON');
    const csv = buildPortfolioCsv(summary, { delimiter: ';' });

    assert.ok(csv.includes('Simbol;Companie;Sector;Țară'));
    assert.ok(csv.includes('Valoare totală (RON);'));
  });

  it('buildExportFilename generează nume determinist YYYY-MM-DD', () => {
    const name = buildExportFilename('InvestMind Portofoliu', 'pdf', new Date('2026-12-01T15:30:00Z'));
    assert.equal(name, 'investmind-portofoliu-2026-12-01.pdf');
  });
});

describe('pdfExport - Raport PDF cu diagrame de alocare și tabel poziții', () => {
  it('buildPortfolioPdfDocument generează un PDF valid cu diagrame de alocare și poziții', async () => {
    const summary = calculatePortfolioSummary(SEED_TRANSACTIONS, MOCK_COMPANIES, 'USD');
    const doc = await buildPortfolioPdfDocument(summary, {
      dataSource: 'Date Simulate (yfinance)',
      lastUpdated: '2026-12-01T12:00:00Z',
      accountEmail: 'investitor@investmind.ro',
    });

    const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
    const header = new TextDecoder().decode(pdfBytes.slice(0, 5));
    assert.equal(header, '%PDF-');
    assert.ok(pdfBytes.length > 2000);
    assert.ok(doc.getNumberOfPages() >= 1);

    const internalPages = (doc.internal.pages as unknown[])
      .filter((p): p is string[] => Array.isArray(p))
      .map((p) => p.join('\n'))
      .join('\n');
    assert.ok(internalPages.includes('Alocare pe companii'));
    assert.ok(internalPages.includes('Alocare pe sectoare'));
    assert.ok(internalPages.includes('Tabel pozitii curente'));
    assert.ok(internalPages.includes('AAPL'));
  });

  it('buildPortfolioPdfDocument gestionează fără erori un portofoliu gol', async () => {
    const emptySummary = calculatePortfolioSummary([], MOCK_COMPANIES, 'RON');
    const doc = await buildPortfolioPdfDocument(emptySummary, {
      dataSource: 'Date Simulate',
      lastUpdated: '2026-12-01T12:00:00Z',
    });

    const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
    const header = new TextDecoder().decode(pdfBytes.slice(0, 5));
    assert.equal(header, '%PDF-');
    assert.equal(doc.getNumberOfPages(), 1);
  });
});
