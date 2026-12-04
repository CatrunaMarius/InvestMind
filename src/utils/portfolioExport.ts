/**
 * Modul pur de export pentru portofoliu:
 * - Generator CSV compatibil cu Microsoft Excel (UTF-8 BOM, RFC-4180, separator configurabil)
 * - Utilitare de denumire fișier și descărcare locală prin Blob (fără window.open)
 */
import type { PortfolioSummary } from '../types/finance';

export interface CsvExportOptions {
  delimiter?: ',' | ';';
  generatedAt?: string;
  dataSource?: string;
}

export function escapeCsvField(
  value: string | number | null | undefined,
  delimiter: ',' | ';' = ',',
): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const needsQuotes =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');
  if (!needsQuotes) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

function roundCsvNumber(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '0';
  return val.toFixed(decimals);
}

export function buildExportFilename(
  prefix: string,
  extension: 'csv' | 'pdf' | 'json',
  date: Date = new Date(),
): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${safePrefix}-${y}-${m}-${d}.${extension}`;
}

export function buildPortfolioCsv(
  summary: PortfolioSummary,
  options: CsvExportOptions = {},
): string {
  const delimiter = options.delimiter ?? ',';
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const dataSource = options.dataSource ?? 'Date Simulate (yfinance)';
  const curr = summary.displayCurrency;

  const row = (cells: Array<string | number | null | undefined>): string =>
    cells.map((cell) => escapeCsvField(cell, delimiter)).join(delimiter);

  const lines: string[] = [];

  // Secțiunea 1: Sumar portofoliu
  lines.push(row(['Raport Portofoliu InvestMind', 'Informare educativă - nu reprezintă recomandare financiară']));
  lines.push(row(['Data generării', generatedAt]));
  lines.push(row(['Sursă date', dataSource]));
  lines.push(row(['Monedă afișare', curr]));
  lines.push(row([`Valoare totală (${curr})`, roundCsvNumber(summary.totalValue)]));
  lines.push(row([`Capital investit (${curr})`, roundCsvNumber(summary.totalInvested)]));
  lines.push(row([`Profit / Pierdere (${curr})`, roundCsvNumber(summary.totalProfitLoss)]));
  lines.push(row(['Profit / Pierdere (%)', roundCsvNumber(summary.totalProfitLossPercent)]));
  lines.push(row([`Venit anual estimat din dividende (${curr})`, roundCsvNumber(summary.estimatedAnnualDividend)]));
  lines.push(row(['Randament dividend portofoliu (%)', roundCsvNumber(summary.portfolioDividendYield)]));
  lines.push('');

  // Secțiunea 2: Tabel poziții
  lines.push(
    row([
      'Simbol',
      'Companie',
      'Sector',
      'Țară',
      'Monedă nativă',
      'Cantitate',
      'Preț mediu (nativ)',
      'Preț curent (nativ)',
      `Cost total (${curr})`,
      `Valoare piață (${curr})`,
      `Profit / Pierdere (${curr})`,
      'Profit / Pierdere (%)',
      'Pondere (%)',
      `Dividend anual estimat (${curr})`,
    ]),
  );

  for (const pos of summary.positions) {
    lines.push(
      row([
        pos.ticker,
        pos.companyName,
        pos.sector,
        pos.country,
        pos.nativeCurrency,
        roundCsvNumber(pos.quantity, pos.quantity % 1 === 0 ? 0 : 4),
        roundCsvNumber(pos.avgBuyPriceNative),
        roundCsvNumber(pos.currentPriceNative),
        roundCsvNumber(pos.costBasisDisplay),
        roundCsvNumber(pos.marketValueDisplay),
        roundCsvNumber(pos.profitLossDisplay),
        roundCsvNumber(pos.profitLossPercent),
        roundCsvNumber(pos.weightPercent, 2),
        roundCsvNumber(pos.estimatedAnnualDividendDisplay),
      ]),
    );
  }

  lines.push('');

  // Secțiunea 3: Alocare pe companii, sectoare și țări
  lines.push(row(['Categorie alocare', 'Segment', `Valoare (${curr})`, 'Pondere (%)']));
  for (const slice of summary.byCompany) {
    lines.push(row(['Companie', slice.label, roundCsvNumber(slice.value), roundCsvNumber(slice.percent, 2)]));
  }
  for (const slice of summary.bySector) {
    lines.push(row(['Sector', slice.label, roundCsvNumber(slice.value), roundCsvNumber(slice.percent, 2)]));
  }
  for (const slice of summary.byCountry) {
    lines.push(row(['Țară', slice.label, roundCsvNumber(slice.value), roundCsvNumber(slice.percent, 2)]));
  }

  // UTF-8 BOM pentru deschidere corectă a diacriticelor în Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}`;
}

export function triggerBlobDownload(
  content: Blob | string,
  filename: string,
  mimeType: string,
): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
