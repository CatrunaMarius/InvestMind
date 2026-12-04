/**
 * Generator de raport PDF detaliat pentru portofoliul InvestMind folosind jsPDF.
 * Include: antet cu sursa datelor, indicatorii KPI principali, grafice vectoriale
 * de alocare (Companii, Sectoare, Țări), evoluție în timp și tabelul complet al pozițiilor.
 * Încarcă dinamic fontul DejaVu Sans pentru suport complet al diacriticelor românești.
 */
import { jsPDF } from 'jspdf';
import type { AllocationSlice, PortfolioSummary } from '../types/finance';
import {
  formatDateTimeRo,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedMoney,
} from './formatters';
import { buildExportFilename } from './portfolioExport';

export interface PdfExportOptions {
  dataSource: string;
  lastUpdated: string;
  accountEmail?: string | null;
}

interface FontCache {
  regularBase64: string;
  boldBase64: string;
}

let cachedFonts: FontCache | null = null;

const CHART_PALETTE: Array<[number, number, number]> = [
  [37, 99, 235],   // blue-600
  [14, 165, 233],  // sky-500
  [99, 102, 241],  // indigo-500
  [20, 184, 166],  // teal-500
  [245, 158, 11],  // amber-500
  [100, 116, 139], // slate-500
];

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function loadUnicodeFonts(): Promise<FontCache | null> {
  if (cachedFonts) return cachedFonts;
  try {
    const [regRes, boldRes] = await Promise.all([
      fetch('/src/assets/fonts/DejaVuSans.ttf'),
      fetch('/src/assets/fonts/DejaVuSans-Bold.ttf'),
    ]);
    if (!regRes.ok || !boldRes.ok) return null;
    const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
    cachedFonts = {
      regularBase64: arrayBufferToBase64(regBuf),
      boldBase64: arrayBufferToBase64(boldBuf),
    };
    return cachedFonts;
  } catch {
    return null;
  }
}

function toAsciiFallback(text: string): string {
  return text
    .replace(/[ăâ]/g, 'a')
    .replace(/[ĂÂ]/g, 'A')
    .replace(/î/g, 'i')
    .replace(/Î/g, 'I')
    .replace(/[șş]/g, 's')
    .replace(/[ȘŞ]/g, 'S')
    .replace(/[țţ]/g, 't')
    .replace(/[ȚŢ]/g, 'T');
}

function drawDonutChart(
  doc: jsPDF,
  slices: AllocationSlice[],
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
): void {
  if (slices.length === 0) return;

  const totalPct = slices.reduce((sum, s) => sum + Math.max(0, s.percent), 0);
  if (totalPct <= 0) return;

  let currentDeg = -90; // pornim din vârful cercului (ora 12)
  const stepDeg = 5;

  slices.forEach((slice, idx) => {
    const sweepDeg = (Math.max(0, slice.percent) / totalPct) * 360;
    if (sweepDeg <= 0.1) return;

    const [r, g, b] = CHART_PALETTE[idx % CHART_PALETTE.length];
    doc.setFillColor(r, g, b);
    doc.setDrawColor(r, g, b);

    const steps = Math.max(1, Math.ceil(sweepDeg / stepDeg));
    const delta = sweepDeg / steps;

    for (let s = 0; s < steps; s++) {
      const a1 = ((currentDeg + s * delta) * Math.PI) / 180;
      const a2 = ((currentDeg + (s + 1) * delta) * Math.PI) / 180;
      const x1 = cx + outerR * Math.cos(a1);
      const y1 = cy + outerR * Math.sin(a1);
      const x2 = cx + outerR * Math.cos(a2);
      const y2 = cy + outerR * Math.sin(a2);
      doc.triangle(cx, cy, x1, y1, x2, y2, 'F');
    }

    currentDeg += sweepDeg;
  });

  // Decupaj central pentru diagramă de tip donut + contur subtil
  doc.setFillColor(248, 250, 252);
  doc.circle(cx, cy, innerR, 'F');
}

function drawAllocationBlock(
  doc: jsPDF,
  fontName: string,
  safeText: (s: string) => string,
  title: string,
  slices: AllocationSlice[],
  currency: PortfolioSummary['displayCurrency'],
  x: number,
  y: number,
  width: number,
): number {
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  const topSlices = slices.slice(0, 6);
  const donutHeight = topSlices.length > 0 ? 31 : 0;
  const blockHeight = 14 + donutHeight + Math.max(topSlices.length, 1) * 7.8;
  doc.roundedRect(x, y, width, blockHeight, 2, 2, 'FD');

  doc.setFont(fontName, 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(safeText(title), x + 4, y + 6.5);

  if (topSlices.length === 0) {
    doc.setFont(fontName, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(safeText('Fără date de alocare.'), x + 4, y + 13);
    return blockHeight;
  }

  // Diagramă circulară (donut) de alocare vizuală
  const donutCenterX = x + width / 2;
  const donutCenterY = y + 23.5;
  drawDonutChart(doc, topSlices, donutCenterX, donutCenterY, 12.2, 6.2);

  // Procent lider în centrul diagramei donut
  const leader = topSlices[0];
  doc.setFont(fontName, 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text(safeText(`${formatNumber(leader.percent, 0)}%`), donutCenterX, donutCenterY + 1, {
    align: 'center',
  });

  // Bară segmentată compactă sub diagramă
  const barX = x + 4;
  const barY = y + 38.5;
  const barW = width - 8;
  const barH = 2.6;
  let cursorX = barX;
  topSlices.forEach((slice, idx) => {
    const segW = Math.max((slice.percent / 100) * barW, 0.8);
    const [r, g, b] = CHART_PALETTE[idx % CHART_PALETTE.length];
    doc.setFillColor(r, g, b);
    doc.rect(cursorX, barY, Math.min(segW, barX + barW - cursorX), barH, 'F');
    cursorX += segW;
  });

  // Legendă cu procente și valori
  let rowY = y + 46;
  topSlices.forEach((slice, idx) => {
    const [r, g, b] = CHART_PALETTE[idx % CHART_PALETTE.length];
    doc.setFillColor(r, g, b);
    doc.rect(x + 4, rowY - 2.3, 2.4, 2.4, 'F');

    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(30, 41, 59);
    const labelStr = safeText(
      slice.label.length > 16 ? `${slice.label.slice(0, 14)}...` : slice.label,
    );
    doc.text(labelStr, x + 8.5, rowY);

    const valStr = safeText(
      `${formatNumber(slice.percent, 1)}% (${formatMoney(slice.value, currency, 0)})`,
    );
    doc.setFont(fontName, 'bold');
    doc.setFontSize(7.0);
    doc.text(valStr, x + width - 4, rowY, { align: 'right' });

    rowY += 7.5;
  });

  return blockHeight;
}

export async function buildPortfolioPdfDocument(
  summary: PortfolioSummary,
  options: PdfExportOptions,
): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const fonts = await loadUnicodeFonts();
  let fontName = 'helvetica';
  let hasUnicodeFont = false;

  if (fonts) {
    doc.addFileToVFS('DejaVuSans.ttf', fonts.regularBase64);
    doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
    doc.addFileToVFS('DejaVuSans-Bold.ttf', fonts.boldBase64);
    doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
    fontName = 'DejaVuSans';
    hasUnicodeFont = true;
  }

  const safeText = (s: string): string => (hasUnicodeFont ? s : toAsciiFallback(s));
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const curr = summary.displayCurrency;

  // 1. Antet raport
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setFont(fontName, 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(safeText('InvestMind — Raport Portofoliu'), margin, 12);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const generatedLabel = `Generat: ${formatDateTimeRo(new Date().toISOString())} · Sursă date: ${options.dataSource} (${formatDateTimeRo(options.lastUpdated)})`;
  doc.text(safeText(generatedLabel), margin, 18.5);

  const accountLine = options.accountEmail
    ? `Cont sincronizat: ${options.accountEmail} · Monedă raport: ${curr}`
    : `Sesiune locală · Monedă raport: ${curr}`;
  doc.text(safeText(accountLine), margin, 23.5);

  let y = 34;

  // 2. Bandă KPI (4 carduri)
  const cardGap = 3.5;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 21;
  const isGain = summary.totalProfitLoss >= 0;

  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    color?: [number, number, number];
  }> = [
    {
      label: 'Valoare portofoliu',
      value: formatMoney(summary.totalValue, curr),
      sub: `${summary.positions.length} poziții active`,
    },
    {
      label: 'Capital investit',
      value: formatMoney(summary.totalInvested, curr),
      sub: 'Include comisioane',
    },
    {
      label: 'Profit / Pierdere',
      value: formatSignedMoney(summary.totalProfitLoss, curr),
      sub: formatPercent(summary.totalProfitLossPercent, 2, true),
      color: isGain ? [22, 163, 74] : [220, 38, 38],
    },
    {
      label: 'Dividende anuale est.',
      value: formatMoney(summary.estimatedAnnualDividend, curr),
      sub: `Randament: ${formatPercent(summary.portfolioDividendYield)}`,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cx = margin + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, y, cardW, cardH, 2, 2, 'FD');

    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(safeText(kpi.label), cx + 3, y + 5.5);

    doc.setFont(fontName, 'bold');
    doc.setFontSize(10);
    if (kpi.color) doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    else doc.setTextColor(15, 23, 42);
    doc.text(safeText(kpi.value), cx + 3, y + 12.5);

    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.2);
    if (kpi.color) doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    else doc.setTextColor(100, 116, 139);
    doc.text(safeText(kpi.sub), cx + 3, y + 17.8);
  });

  y += cardH + 7;

  // 3. Grafice de alocare (3 coloane: Companii, Sectoare, Țări)
  doc.setFont(fontName, 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(safeText('Structură și grafice de alocare'), margin, y);
  y += 4;

  const colGap = 3.5;
  const colW = (contentWidth - colGap * 2) / 3;

  const h1 = drawAllocationBlock(
    doc,
    fontName,
    safeText,
    'Alocare pe companii',
    summary.byCompany,
    curr,
    margin,
    y,
    colW,
  );
  const h2 = drawAllocationBlock(
    doc,
    fontName,
    safeText,
    'Alocare pe sectoare',
    summary.bySector,
    curr,
    margin + colW + colGap,
    y,
    colW,
  );
  const h3 = drawAllocationBlock(
    doc,
    fontName,
    safeText,
    'Alocare pe țări',
    summary.byCountry,
    curr,
    margin + (colW + colGap) * 2,
    y,
    colW,
  );

  y += Math.max(h1, h2, h3) + 8;

  // 4. Mini grafic evoluție istorică (dacă există cel puțin 2 puncte)
  if (summary.history.length >= 2) {
    const chartBoxH = 34;
    if (y + chartBoxH + 20 > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, chartBoxH, 2, 2, 'FD');

    doc.setFont(fontName, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(safeText('Evoluția valorii portofoliului (Valoare piață vs. Capital investit)'), margin + 4, y + 6);

    const plotX = margin + 6;
    const plotY = y + 10;
    const plotW = contentWidth - 12;
    const plotH = 18;

    const allVals = summary.history.flatMap((h) => [h.value, h.invested]);
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = maxV - minV || 1;

    const toX = (i: number) =>
      plotX + (i / Math.max(summary.history.length - 1, 1)) * plotW;
    const toY = (v: number) => plotY + plotH - ((v - minV) / span) * plotH;

    // Linie capital investit (gri)
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.4);
    for (let i = 1; i < summary.history.length; i++) {
      doc.line(
        toX(i - 1),
        toY(summary.history[i - 1].invested),
        toX(i),
        toY(summary.history[i].invested),
      );
    }

    // Linie valoare piață (albastru)
    doc.setDrawColor(37, 99, 235);
    doc.setLineWidth(0.75);
    for (let i = 1; i < summary.history.length; i++) {
      doc.line(
        toX(i - 1),
        toY(summary.history[i - 1].value),
        toX(i),
        toY(summary.history[i].value),
      );
    }

    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    const firstDate = summary.history[0]?.date ?? '';
    const lastDate = summary.history[summary.history.length - 1]?.date ?? '';
    doc.text(safeText(`${firstDate} -> ${lastDate}`), plotX, y + chartBoxH - 2.5);
    doc.text(
      safeText(`Interval: ${formatMoney(minV, curr, 0)} - ${formatMoney(maxV, curr, 0)}`),
      margin + contentWidth - 4,
      y + chartBoxH - 2.5,
      { align: 'right' },
    );

    y += chartBoxH + 8;
  }

  // 5. Tabel poziții curente
  if (y + 24 > pageHeight - 16) {
    doc.addPage();
    y = 18;
  }

  doc.setFont(fontName, 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(safeText(`Tabel poziții curente (${summary.positions.length})`), margin, y);
  y += 4.5;

  const columns: Array<{ header: string; width: number; align: 'left' | 'right' }> = [
    { header: 'Simbol', width: 19, align: 'left' },
    { header: 'Companie', width: 41, align: 'left' },
    { header: 'Cant.', width: 13, align: 'right' },
    { header: 'Preț mediu', width: 23, align: 'right' },
    { header: 'Preț curent', width: 23, align: 'right' },
    { header: `Valoare (${curr})`, width: 26, align: 'right' },
    { header: 'P/L', width: 20, align: 'right' },
    { header: 'Pondere', width: 17, align: 'right' },
  ];

  const drawTableHeader = (startY: number): number => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, startY, contentWidth, 8, 'FD');

    doc.setFont(fontName, 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);

    let cx = margin;
    columns.forEach((col) => {
      const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
      doc.text(safeText(col.header), tx, startY + 5.2, { align: col.align });
      cx += col.width;
    });
    return startY + 8;
  };

  y = drawTableHeader(y);

  if (summary.positions.length === 0) {
    doc.setFont(fontName, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(safeText('Nu există poziții active în portofoliu.'), margin + 2, y + 6);
  } else {
    summary.positions.forEach((pos, idx) => {
      const rowH = 8.5;
      if (y + rowH > pageHeight - 16) {
        doc.addPage();
        y = 18;
        y = drawTableHeader(y);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH, margin + contentWidth, y + rowH);

      const posGain = pos.profitLossDisplay >= 0;
      const cells = [
        pos.ticker,
        pos.companyName.length > 23 ? `${pos.companyName.slice(0, 21)}...` : pos.companyName,
        formatNumber(pos.quantity, pos.quantity % 1 === 0 ? 0 : 2),
        formatMoney(pos.avgBuyPriceNative, pos.nativeCurrency),
        formatMoney(pos.currentPriceNative, pos.nativeCurrency),
        formatMoney(pos.marketValueDisplay, curr),
        formatPercent(pos.profitLossPercent, 1, true),
        `${formatNumber(pos.weightPercent, 1)}%`,
      ];

      let cx = margin;
      columns.forEach((col, cIdx) => {
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        if (cIdx === 0) {
          doc.setFont(fontName, 'bold');
          doc.setTextColor(37, 99, 235);
        } else if (cIdx === 6) {
          doc.setFont(fontName, 'bold');
          doc.setTextColor(posGain ? 22 : 220, posGain ? 163 : 38, posGain ? 74 : 38);
        } else {
          doc.setFont(fontName, 'normal');
          doc.setTextColor(30, 41, 59);
        }
        doc.setFontSize(7.6);
        doc.text(safeText(cells[cIdx]), tx, y + 5.6, { align: col.align });
        cx += col.width;
      });

      y += rowH;
    });
  }

  // 6. Subsol cu disclaimer educativ pe fiecare pagină
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      safeText('InvestMind · Material cu scop educativ. Nu reprezintă recomandare financiară.'),
      margin,
      pageHeight - 7,
    );
    doc.text(
      safeText(`Pagina ${p} din ${totalPages}`),
      pageWidth - margin,
      pageHeight - 7,
      { align: 'right' },
    );
  }

  return doc;
}

export async function exportPortfolioPdf(
  summary: PortfolioSummary,
  options: PdfExportOptions,
): Promise<string> {
  const doc = await buildPortfolioPdfDocument(summary, options);
  const filename = buildExportFilename('investmind-portofoliu', 'pdf');
  doc.save(filename);
  return filename;
}
