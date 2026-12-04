/**
 * Utilitare de formatare în limba română pentru valori financiare, procente și date.
 * Regula de bază: dacă o valoare lipsește (null / undefined / NaN), returnăm explicit „indisponibil”.
 */
import type { CurrencyCode } from '../types/finance';

export const UNAVAILABLE_LABEL = 'indisponibil';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  RON: 'RON',
};

export function formatMoney(
  value: number | null | undefined,
  currency: CurrencyCode,
  decimals = 2,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return UNAVAILABLE_LABEL;
  }
  const formatted = new Intl.NumberFormat('ro-RO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);

  if (currency === 'RON') {
    return `${formatted} RON`;
  }
  return `${CURRENCY_SYMBOLS[currency]}${formatted}`;
}

export function formatSignedMoney(
  value: number | null | undefined,
  currency: CurrencyCode,
  decimals = 2,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return UNAVAILABLE_LABEL;
  }
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${formatMoney(Math.abs(value), currency, decimals)}`;
}

export function formatPercent(
  value: number | null | undefined,
  decimals = 2,
  withSign = false,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return UNAVAILABLE_LABEL;
  }
  const sign = withSign ? (value > 0 ? '+' : value < 0 ? '-' : '') : value < 0 ? '-' : '';
  const formatted = new Intl.NumberFormat('ro-RO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));
  return `${sign}${formatted}%`;
}

export function formatNumber(
  value: number | null | undefined,
  decimals = 2,
  suffix = '',
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return UNAVAILABLE_LABEL;
  }
  const formatted = new Intl.NumberFormat('ro-RO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
  return suffix ? `${formatted}${suffix}` : formatted;
}

export function formatBillions(
  value: number | null | undefined,
  currency: CurrencyCode,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return UNAVAILABLE_LABEL;
  }
  if (value >= 1000) {
    return `${formatNumber(value / 1000, 2)} trln. ${currency}`;
  }
  return `${formatNumber(value, 2)} mld. ${currency}`;
}

export function formatDateRo(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return UNAVAILABLE_LABEL;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return UNAVAILABLE_LABEL;
  return new Intl.DateTimeFormat('ro-RO', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}

export function formatDateTimeRo(isoString: string | null | undefined): string {
  if (!isoString) return UNAVAILABLE_LABEL;
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return UNAVAILABLE_LABEL;
  return new Intl.DateTimeFormat('ro-RO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}
