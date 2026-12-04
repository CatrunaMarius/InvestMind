/**
 * Motor multi-monedă cu cursuri istorice la data tranzacției (USD, EUR, RON).
 * Permite evaluarea costului de achiziție la cursul istoric real de la data execuției
 * și separarea valorii curente la cursul spot de referință.
 */
import type { CurrencyCode } from '../types/finance';

export interface HistoricalFxAnchor {
  month: string; // YYYY-MM
  eurToUsd: number; // 1 EUR în USD
  usdToRon: number; // 1 USD în RON
}

/**
 * Cursuri spot de referință (aliniate cu 2026-12-01 din setul de date InvestMind).
 */
export const SPOT_FX_TO_USD: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 1.08,
  RON: 0.215,
};

/**
 * Seria de ancore istorice lunare (2020-01 .. 2026-12) bazată pe evoluția EUR/USD și USD/RON.
 * Între două ancore lunare se folosește interpolare liniară pe ziua calendaristică.
 */
export const HISTORICAL_FX_ANCHORS: HistoricalFxAnchor[] = [
  { month: '2020-01', eurToUsd: 1.11, usdToRon: 4.31 },
  { month: '2020-06', eurToUsd: 1.13, usdToRon: 4.28 },
  { month: '2020-12', eurToUsd: 1.22, usdToRon: 3.99 },
  { month: '2021-06', eurToUsd: 1.19, usdToRon: 4.13 },
  { month: '2021-12', eurToUsd: 1.13, usdToRon: 4.38 },
  { month: '2022-06', eurToUsd: 1.05, usdToRon: 4.71 },
  { month: '2022-10', eurToUsd: 0.98, usdToRon: 5.02 },
  { month: '2022-12', eurToUsd: 1.06, usdToRon: 4.64 },
  { month: '2023-06', eurToUsd: 1.09, usdToRon: 4.55 },
  { month: '2023-12', eurToUsd: 1.09, usdToRon: 4.56 },
  { month: '2024-03', eurToUsd: 1.08, usdToRon: 4.59 },
  { month: '2024-06', eurToUsd: 1.07, usdToRon: 4.65 },
  { month: '2024-09', eurToUsd: 1.11, usdToRon: 4.48 },
  { month: '2024-12', eurToUsd: 1.04, usdToRon: 4.78 },
  { month: '2025-03', eurToUsd: 1.08, usdToRon: 4.61 },
  { month: '2025-05', eurToUsd: 1.12, usdToRon: 4.44 },
  { month: '2025-07', eurToUsd: 1.10, usdToRon: 4.52 },
  { month: '2025-09', eurToUsd: 1.09, usdToRon: 4.56 },
  { month: '2025-12', eurToUsd: 1.06, usdToRon: 4.69 },
  { month: '2026-01', eurToUsd: 1.05, usdToRon: 4.73 },
  { month: '2026-02', eurToUsd: 1.06, usdToRon: 4.69 },
  { month: '2026-04', eurToUsd: 1.07, usdToRon: 4.65 },
  { month: '2026-06', eurToUsd: 1.09, usdToRon: 4.57 },
  { month: '2026-09', eurToUsd: 1.08, usdToRon: 4.62 },
  { month: '2026-12', eurToUsd: 1.08, usdToRon: 1 / 0.215 }, // 4.65116279... -> aliniază exact cu SPOT_FX_TO_USD.RON = 0.215
];

function parseIsoDayTimestamp(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  return Number.isFinite(ts) ? ts : null;
}

function getUsdRatesAtDate(isoDate?: string | null): Record<CurrencyCode, number> {
  if (!isoDate) {
    return SPOT_FX_TO_USD;
  }
  const cleanDate = isoDate.slice(0, 10);
  const targetTs = parseIsoDayTimestamp(cleanDate);
  if (targetTs === null) {
    return SPOT_FX_TO_USD;
  }

  const anchorPoints = HISTORICAL_FX_ANCHORS.map((a) => ({
    ts: Date.parse(`${a.month}-01T00:00:00Z`),
    eurToUsd: a.eurToUsd,
    usdToRon: a.usdToRon,
  }));

  if (targetTs <= anchorPoints[0].ts) {
    const first = anchorPoints[0];
    return { USD: 1, EUR: first.eurToUsd, RON: 1 / first.usdToRon };
  }

  const last = anchorPoints[anchorPoints.length - 1];
  if (targetTs >= last.ts) {
    return SPOT_FX_TO_USD;
  }

  for (let i = 0; i < anchorPoints.length - 1; i++) {
    const a = anchorPoints[i];
    const b = anchorPoints[i + 1];
    if (targetTs >= a.ts && targetTs <= b.ts) {
      const span = Math.max(1, b.ts - a.ts);
      const t = (targetTs - a.ts) / span;
      const eurToUsd = a.eurToUsd + (b.eurToUsd - a.eurToUsd) * t;
      const usdToRon = a.usdToRon + (b.usdToRon - a.usdToRon) * t;
      return {
        USD: 1,
        EUR: eurToUsd,
        RON: 1 / usdToRon,
      };
    }
  }

  return SPOT_FX_TO_USD;
}

/**
 * Returnează cursul de schimb istoric (1 unitate `from` exprimată în `to`) la data specificată.
 * Dacă `isoDate` lipsește, folosește cursul spot de referință.
 */
export function getHistoricalFxRate(
  from: CurrencyCode,
  to: CurrencyCode,
  isoDate?: string | null,
): number {
  if (from === to) return 1;
  const ratesToUsd = getUsdRatesAtDate(isoDate);
  return ratesToUsd[from] / ratesToUsd[to];
}

/**
 * Convertește o sumă între USD, EUR și RON folosind cursul istoric de la `isoDate`
 * (sau cursul spot curent dacă `isoDate` este omis).
 */
export function convertCurrencyAtDate(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  isoDate?: string | null,
): number {
  if (from === to) return amount;
  return amount * getHistoricalFxRate(from, to, isoDate);
}

/**
 * Returnează un rezumat ușor de afișat cu cursurile istorice relevante la o dată dată.
 */
export function describeFxSnapshotAtDate(isoDate: string): {
  date: string;
  eurToRon: number;
  usdToRon: number;
  eurToUsd: number;
  isHistorical: boolean;
} {
  const cleanDate = isoDate.slice(0, 10);
  const eurToRon = getHistoricalFxRate('EUR', 'RON', cleanDate);
  const usdToRon = getHistoricalFxRate('USD', 'RON', cleanDate);
  const eurToUsd = getHistoricalFxRate('EUR', 'USD', cleanDate);
  return {
    date: cleanDate,
    eurToRon,
    usdToRon,
    eurToUsd,
    isHistorical: cleanDate < '2026-12-01',
  };
}
