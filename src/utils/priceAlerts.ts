/**
 * Logică pură pentru alertele InvestMind:
 * 1. Prag de preț: scade sub X (BELOW) / crește peste Y (ABOVE)
 * 2. Schimbare mare într-o zi (DAILY_CHANGE): |Δ%| >= prag %
 * 3. Dividend anunțat (DIVIDEND_ANNOUNCED): dată ex-dividend / plată în următorul interval de N zile
 * 4. Raport financiar apropiat (EARNINGS_UPCOMING): raportare financiară în următoarele N zile
 * 5. Abatere de la alocarea țintă (ALLOCATION_DRIFT): |pondere curentă % - pondere țintă %| >= prag pp
 */
import type {
  CompanyProfile,
  CurrencyCode,
  EvaluatedPriceAlert,
  PortfolioSummary,
  PriceAlert,
  PriceAlertCondition,
} from '../types/finance';
import { formatDateRo, formatMoney, formatNumber, formatPercent, UNAVAILABLE_LABEL } from './formatters';
import { convertCurrency } from './portfolioCalc';

export interface AlertValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export const ALERT_CONDITION_META: Record<
  PriceAlertCondition,
  {
    label: string;
    shortLabel: string;
    targetLabel: string;
    unitSuffix: string;
    defaultTarget: number;
    maxTarget: number;
  }
> = {
  BELOW: {
    label: 'Preț scade sub (≤)',
    shortLabel: 'Sub prag',
    targetLabel: 'Prag preț',
    unitSuffix: '',
    defaultTarget: 200,
    maxTarget: 10_000_000,
  },
  ABOVE: {
    label: 'Preț crește peste (≥)',
    shortLabel: 'Peste prag',
    targetLabel: 'Prag preț',
    unitSuffix: '',
    defaultTarget: 250,
    maxTarget: 10_000_000,
  },
  DAILY_CHANGE: {
    label: 'Variație mare într-o zi (±%)',
    shortLabel: 'Variație zilnică',
    targetLabel: 'Prag variație (%)',
    unitSuffix: '%',
    defaultTarget: 2.5,
    maxTarget: 100,
  },
  DIVIDEND_ANNOUNCED: {
    label: 'Dividend anunțat / ex-date apropiat',
    shortLabel: 'Dividend anunțat',
    targetLabel: 'Fereastră zile (ex-date / plată)',
    unitSuffix: 'zile',
    defaultTarget: 45,
    maxTarget: 365,
  },
  EARNINGS_UPCOMING: {
    label: 'Raport financiar apropiat',
    shortLabel: 'Raport financiar',
    targetLabel: 'Fereastră zile înainte de raport',
    unitSuffix: 'zile',
    defaultTarget: 21,
    maxTarget: 365,
  },
  ALLOCATION_DRIFT: {
    label: 'Abatere de la alocarea țintă (pp)',
    shortLabel: 'Abatere alocare',
    targetLabel: 'Abatere maximă admisă (pp)',
    unitSuffix: 'pp',
    defaultTarget: 5,
    maxTarget: 100,
  },
};

const VALID_CONDITIONS = Object.keys(ALERT_CONDITION_META) as PriceAlertCondition[];

export function validatePriceAlertInput(input: {
  ticker: string;
  condition: PriceAlertCondition;
  targetPrice: number;
  currency: CurrencyCode;
}): AlertValidationResult {
  const errors: Record<string, string> = {};
  const ticker = (input.ticker || '').trim().toUpperCase();

  if (!ticker || !/^[A-Z0-9.-]{1,16}$/.test(ticker)) {
    errors.ticker = 'Introdu un simbol bursier valid (ex. AAPL, TLV.RO, PORTFOLIO).';
  }
  if (!VALID_CONDITIONS.includes(input.condition)) {
    errors.condition = 'Selectează un tip de alertă valid.';
  }
  const meta = ALERT_CONDITION_META[input.condition];
  const maxAllowed = meta?.maxTarget ?? 10_000_000;
  if (!Number.isFinite(input.targetPrice) || input.targetPrice <= 0 || input.targetPrice > maxAllowed) {
    errors.targetPrice =
      input.condition === 'BELOW' || input.condition === 'ABOVE'
        ? 'Prețul țintă trebuie să fie mai mare decât 0.'
        : `Valoarea pragului trebuie să fie între 0 și ${maxAllowed}.`;
  }
  if (input.currency !== 'USD' && input.currency !== 'EUR' && input.currency !== 'RON') {
    errors.currency = 'Selectează o monedă validă.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

function diffDaysIso(fromIso: string, toIso: string): number | null {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

function inferReferenceDate(companiesByTicker: Record<string, CompanyProfile>): string {
  let latest = '2026-12-01';
  for (const c of Object.values(companiesByTicker)) {
    const d = (c.lastUpdated || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > latest) {
      latest = d;
    }
  }
  return latest;
}

export interface EvaluateAlertsContext {
  referenceDate?: string;
  portfolioSummary?: PortfolioSummary;
  rebalanceTargets?: Record<string, number>;
}

/**
 * Formatează condiția unei alerte într-un text clar în română.
 */
export function formatAlertConditionTargetRo(alert: PriceAlert): string {
  switch (alert.condition) {
    case 'BELOW':
      return `Preț ≤ ${formatMoney(alert.targetPrice, alert.currency)}`;
    case 'ABOVE':
      return `Preț ≥ ${formatMoney(alert.targetPrice, alert.currency)}`;
    case 'DAILY_CHANGE':
      return `Variație zilnică ≥ ±${formatNumber(alert.targetPrice, 1)}%`;
    case 'DIVIDEND_ANNOUNCED':
      return `Dividend în urm. ${Math.round(alert.targetPrice)} zile`;
    case 'EARNINGS_UPCOMING':
      return `Raport financiar în urm. ${Math.round(alert.targetPrice)} zile`;
    case 'ALLOCATION_DRIFT':
      return `Abatere alocare ≥ ±${formatNumber(alert.targetPrice, 1)} pp`;
  }
}

/**
 * Evaluează lista de alerte în raport cu cotațiile, dividendele, rapoartele financiare și alocarea țintă.
 */
export function evaluatePriceAlerts(
  alerts: PriceAlert[],
  companiesByTicker: Record<string, CompanyProfile>,
  context: EvaluateAlertsContext = {},
): EvaluatedPriceAlert[] {
  const refDate = context.referenceDate ?? inferReferenceDate(companiesByTicker);

  return alerts
    .map((alert) => {
      const symbol = alert.ticker.trim().toUpperCase();
      const company = companiesByTicker[symbol];

      const currentPriceInAlertCurrency =
        company && Number.isFinite(company.currentPrice) && company.currentPrice > 0
          ? convertCurrency(company.currentPrice, company.currency, alert.currency)
          : null;

      let conditionMet = false;
      let distancePercent: number | null = null;
      let currentMetricDisplay =
        currentPriceInAlertCurrency !== null
          ? formatMoney(currentPriceInAlertCurrency, alert.currency)
          : UNAVAILABLE_LABEL;
      let triggerSummaryRo = '';

      if (alert.condition === 'BELOW' || alert.condition === 'ABOVE') {
        if (currentPriceInAlertCurrency !== null && currentPriceInAlertCurrency > 0) {
          conditionMet =
            alert.condition === 'BELOW'
              ? currentPriceInAlertCurrency <= alert.targetPrice
              : currentPriceInAlertCurrency >= alert.targetPrice;
          distancePercent =
            ((alert.targetPrice - currentPriceInAlertCurrency) / currentPriceInAlertCurrency) * 100;
          triggerSummaryRo = `${currentMetricDisplay} ${alert.condition === 'BELOW' ? '≤' : '≥'} prag ${formatMoney(alert.targetPrice, alert.currency)}`;
        }
      } else if (alert.condition === 'DAILY_CHANGE') {
        if (company && company.previousClose > 0) {
          const pct = ((company.currentPrice - company.previousClose) / company.previousClose) * 100;
          currentMetricDisplay = formatPercent(pct, 2, true);
          distancePercent = Math.abs(pct) - alert.targetPrice;
          conditionMet = Math.abs(pct) >= alert.targetPrice;
          triggerSummaryRo = `Variație zilnică ${currentMetricDisplay} (prag ±${formatNumber(alert.targetPrice, 1)}%)`;
        } else {
          currentMetricDisplay = UNAVAILABLE_LABEL;
        }
      } else if (alert.condition === 'DIVIDEND_ANNOUNCED') {
        if (!company || !company.dividend.paysDividend) {
          currentMetricDisplay = 'Fără dividend';
        } else {
          const nextEx = company.dividend.nextExDate;
          const nextPay = company.dividend.nextPayDate;
          const daysEx = nextEx ? diffDaysIso(refDate, nextEx) : null;
          const daysPay = nextPay ? diffDaysIso(refDate, nextPay) : null;
          const candidateDays = [daysEx, daysPay].filter(
            (d): d is number => d !== null && d >= 0,
          );
          const soonest = candidateDays.length > 0 ? Math.min(...candidateDays) : null;
          if (soonest !== null) {
            currentMetricDisplay = `Peste ${soonest} zile (${formatDateRo(nextEx ?? nextPay)})`;
            distancePercent = alert.targetPrice - soonest;
            conditionMet = soonest <= alert.targetPrice;
            triggerSummaryRo = `Dividend ex-date ${formatDateRo(nextEx ?? nextPay)} (${soonest} zile rămase)`;
          } else {
            currentMetricDisplay = UNAVAILABLE_LABEL;
          }
        }
      } else if (alert.condition === 'EARNINGS_UPCOMING') {
        const earningsDate = company?.nextEarningsDate ?? null;
        const days = earningsDate ? diffDaysIso(refDate, earningsDate) : null;
        if (earningsDate && days !== null && days >= 0) {
          currentMetricDisplay = `Peste ${days} zile (${formatDateRo(earningsDate)})`;
          distancePercent = alert.targetPrice - days;
          conditionMet = days <= alert.targetPrice;
          triggerSummaryRo = `Raport financiar pe ${formatDateRo(earningsDate)} (în ${days} zile)`;
        } else {
          currentMetricDisplay = UNAVAILABLE_LABEL;
        }
      } else if (alert.condition === 'ALLOCATION_DRIFT') {
        const positions = context.portfolioSummary?.positions ?? [];
        const targets = context.rebalanceTargets ?? {};
        const pos = positions.find((p) => p.ticker.toUpperCase() === symbol);
        const actualPct = pos?.weightPercent ?? 0;
        const hasExplicitTarget = typeof targets[symbol] === 'number' && Number.isFinite(targets[symbol]);
        // Dacă nu există țintă salvată încă în Rebalansare, folosim alocarea egală implicită a portofoliului
        const targetPct = hasExplicitTarget
          ? targets[symbol]
          : positions.length > 0
            ? 100 / positions.length
            : 0;
        const drift = actualPct - targetPct;
        if (positions.length > 0) {
          currentMetricDisplay = `${formatNumber(actualPct, 1)}% vs țintă ${formatNumber(targetPct, 1)}% (${drift >= 0 ? '+' : ''}${formatNumber(drift, 1)} pp)`;
          distancePercent = drift;
          conditionMet = Math.abs(drift) >= alert.targetPrice;
          triggerSummaryRo = `Pondere ${formatNumber(actualPct, 1)}% față de ținta ${formatNumber(targetPct, 1)}% (abatere ${drift >= 0 ? '+' : ''}${formatNumber(drift, 1)} pp)`;
        } else {
          currentMetricDisplay = 'Portofoliu gol';
        }
      }

      const isTriggered = alert.active && conditionMet;
      const isUnreadNotification = isTriggered && !alert.acknowledgedAt;

      return {
        alert,
        companyName:
          company?.name || (symbol === 'PORTFOLIO' ? 'Portofoliu InvestMind' : symbol),
        currentPriceInAlertCurrency,
        isTriggered,
        isUnreadNotification,
        distancePercent,
        triggerSummaryRo,
        currentMetricDisplay,
      };
    })
    .sort((a, b) => {
      if (a.isUnreadNotification !== b.isUnreadNotification) {
        return a.isUnreadNotification ? -1 : 1;
      }
      if (a.isTriggered !== b.isTriggered) {
        return a.isTriggered ? -1 : 1;
      }
      if (a.alert.active !== b.alert.active) {
        return a.alert.active ? -1 : 1;
      }
      return b.alert.createdAt.localeCompare(a.alert.createdAt);
    });
}

export const SEED_PRICE_ALERTS: PriceAlert[] = [
  {
    id: 'alert-seed-1',
    ticker: 'MSFT',
    condition: 'ABOVE',
    targetPrice: 430,
    currency: 'USD',
    active: true,
    note: 'Prag depășit — verifică evaluarea P/E înainte de o nouă cumpărare.',
    createdAt: '2026-11-20T09:30:00Z',
    acknowledgedAt: null,
  },
  {
    id: 'alert-seed-2',
    ticker: 'AAPL',
    condition: 'BELOW',
    targetPrice: 210,
    currency: 'USD',
    active: true,
    note: 'Zonă interesantă pentru acumulare pe termen lung.',
    createdAt: '2026-11-22T14:15:00Z',
    acknowledgedAt: null,
  },
  {
    id: 'alert-seed-3',
    ticker: 'SNN.RO',
    condition: 'EARNINGS_UPCOMING',
    targetPrice: 21,
    currency: 'RON',
    active: true,
    note: 'Verifică estimările de producție și dividend înainte de publicarea raportului.',
    createdAt: '2026-11-24T10:00:00Z',
    acknowledgedAt: null,
  },
  {
    id: 'alert-seed-4',
    ticker: 'O',
    condition: 'DIVIDEND_ANNOUNCED',
    targetPrice: 35,
    currency: 'USD',
    active: true,
    note: 'Monitorizare dată ex-dividend pentru încasarea dividendului lunar.',
    createdAt: '2026-11-25T11:00:00Z',
    acknowledgedAt: null,
  },
];
