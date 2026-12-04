/**
 * Export / Backup complet JSON pentru InvestMind + Restaurare cu validare strictă a schemei.
 * Exclude explicit orice chei API, tokeni sau date sensibile.
 */
import type {
  ConcentrationThresholds,
  CurrencyCode,
  DecisionEmotion,
  DecisionJournalEntry,
  DividendTaxConfig,
  InvestmentThesis,
  InvestmentThesisStatus,
  PortfolioAccount,
  PriceAlert,
  PriceAlertCondition,
  Transaction,
  TransactionType,
  WatchlistItem,
} from '../types/finance';
import { DEFAULT_DIVIDEND_TAX_CONFIG } from './dividendCalc';

export interface InvestMindBackupData {
  portfolios?: PortfolioAccount[];
  transactions: Transaction[];
  displayCurrency: CurrencyCode;
  priceAlerts: PriceAlert[];
  decisionJournals: Record<string, DecisionJournalEntry>;
  watchlist: WatchlistItem[];
  investmentTheses: InvestmentThesis[];
  checklistConfirmations: Record<string, Record<string, boolean>>;
  concentrationThresholds: ConcentrationThresholds;
  rebalanceTargets: Record<string, number>;
  dividendTaxConfig: DividendTaxConfig;
  completedLessons: string[];
}

export interface InvestMindBackupEnvelope {
  format: 'investmind-backup';
  version: 1;
  exportedAt: string;
  disclaimer: string;
  data: InvestMindBackupData;
}

const VALID_CURRENCIES = new Set<CurrencyCode>(['USD', 'EUR', 'RON']);
const VALID_ALERT_CONDITIONS = new Set<PriceAlertCondition>([
  'BELOW',
  'ABOVE',
  'DAILY_CHANGE',
  'DIVIDEND_ANNOUNCED',
  'EARNINGS_UPCOMING',
  'ALLOCATION_DRIFT',
]);
const VALID_EMOTIONS = new Set<DecisionEmotion>([
  'calm_analitic',
  'incredere_ridicata',
  'fomo',
  'panica',
  'lacomie',
  'indoiala',
  'neutru',
]);
const VALID_THESIS_STATUSES = new Set<InvestmentThesisStatus>([
  'activa',
  'necesita_atentie',
  'posibil_invalidata',
]);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;
const TICKER_RE = /^[A-Z0-9][A-Z0-9._-]{0,14}$/;
const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

function containsUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 10 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => containsUnsafeKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(key)) return true;
    if (containsUnsafeKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function asCurrency(val: unknown, fallback: CurrencyCode = 'USD'): CurrencyCode {
  return typeof val === 'string' && VALID_CURRENCIES.has(val as CurrencyCode)
    ? (val as CurrencyCode)
    : fallback;
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function asBoundedString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

export function buildFullBackupEnvelope(
  data: InvestMindBackupData,
  exportedAt: string = new Date().toISOString(),
): InvestMindBackupEnvelope {
  return {
    format: 'investmind-backup',
    version: 1,
    exportedAt,
    disclaimer:
      'Backup educativ InvestMind. Nu include chei API sau date de autentificare. Nu reprezintă consultanță financiară.',
    data: {
      ...(Array.isArray(data.portfolios)
        ? { portfolios: data.portfolios.map((p) => ({ ...p })) }
        : {}),
      transactions: data.transactions.map((t) => ({ ...t })),
      displayCurrency: asCurrency(data.displayCurrency, 'USD'),
      priceAlerts: data.priceAlerts.map((a) => ({ ...a })),
      decisionJournals: { ...data.decisionJournals },
      watchlist: data.watchlist.map((w) => ({ ...w })),
      investmentTheses: data.investmentTheses.map((th) => ({ ...th })),
      checklistConfirmations: { ...data.checklistConfirmations },
      concentrationThresholds: { ...data.concentrationThresholds },
      rebalanceTargets: { ...data.rebalanceTargets },
      dividendTaxConfig: { ...data.dividendTaxConfig },
      completedLessons: [...data.completedLessons],
    },
  };
}

export function serializeFullBackupJson(data: InvestMindBackupData): string {
  return JSON.stringify(buildFullBackupEnvelope(data), null, 2);
}

export type BackupParseResult =
  | {
      ok: true;
      data: InvestMindBackupData;
      exportedAt: string;
      counts: {
        transactions: number;
        alerts: number;
        watchlist: number;
        journals: number;
        theses: number;
      };
    }
  | { ok: false; error: string };

export function parseAndValidateBackupJson(rawText: string): BackupParseResult {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: 'Fișierul de backup este gol.' };
  }
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Fișierul de backup depășește limita de 5 MB.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Fișierul nu conține JSON valid.' };
  }

  if (!isPlainRecord(parsed) || containsUnsafeKeys(parsed)) {
    return { ok: false, error: 'Structură JSON invalidă sau nesigură.' };
  }

  if (parsed.format !== 'investmind-backup' || parsed.version !== 1 || !isPlainRecord(parsed.data)) {
    return {
      ok: false,
      error: 'Format de backup nerecunoscut. Selectează un fișier exportat din InvestMind (v1).',
    };
  }

  const d = parsed.data;

  // 0. Portofolii (opțional pentru compatibilitate cu backup-uri mai vechi)
  const portfolios: PortfolioAccount[] | undefined = Array.isArray(d.portfolios)
    ? d.portfolios
        .filter((p): p is Record<string, unknown> => isPlainRecord(p))
        .map((p) => ({
          id: asBoundedString(p.id, 80),
          name: asBoundedString(p.name, 80),
          description: asBoundedString(p.description, 200) || undefined,
          createdAt: asBoundedString(p.createdAt, 40) || new Date().toISOString(),
        }))
        .filter((p) => p.id.length > 0 && p.name.length > 0)
    : undefined;

  // 1. Tranzacții
  if (!Array.isArray(d.transactions)) {
    return { ok: false, error: 'Câmpul transactions lipsește sau este invalid.' };
  }
  const VALID_TX_TYPES = new Set<TransactionType>(['BUY', 'SELL', 'SPLIT', 'STOCK_DIVIDEND']);
  const transactions: Transaction[] = [];
  for (let i = 0; i < d.transactions.length; i++) {
    const item = d.transactions[i];
    if (!isPlainRecord(item)) {
      return { ok: false, error: `Tranzacția #${i + 1} are structură invalidă.` };
    }
    const id = asBoundedString(item.id, 80);
    const portfolioId = asBoundedString(item.portfolioId, 80) || undefined;
    const ticker = asBoundedString(item.ticker, 16).toUpperCase();
    const type =
      typeof item.type === 'string' && VALID_TX_TYPES.has(item.type as TransactionType)
        ? (item.type as TransactionType)
        : null;
    const quantity = asFiniteNumber(item.quantity);
    const price = asFiniteNumber(item.price ?? 0);
    const splitRatio = item.splitRatio !== undefined ? asFiniteNumber(item.splitRatio) : null;
    const commission = asFiniteNumber(item.commission ?? 0) ?? 0;
    const date = asBoundedString(item.date, 20);
    const currency = asCurrency(item.currency, 'USD');

    const requiresPositivePrice = type === 'BUY' || type === 'SELL';
    const validPrice =
      price !== null && (requiresPositivePrice ? price > 0 : price >= 0);
    const validQty =
      type === 'SPLIT'
        ? (quantity !== null && quantity > 0) || (splitRatio !== null && splitRatio > 0)
        : quantity !== null && quantity > 0;

    if (
      !id ||
      !TICKER_RE.test(ticker) ||
      !type ||
      !validQty ||
      !validPrice ||
      commission < 0 ||
      !ISO_DATE_PREFIX_RE.test(date)
    ) {
      return {
        ok: false,
        error: `Tranzacția #${i + 1} (${ticker || 'necunoscut'}) conține valori invalide.`,
      };
    }

    const notes = asBoundedString(item.notes, 500);
    transactions.push({
      id,
      ...(portfolioId ? { portfolioId } : {}),
      ticker,
      type,
      quantity: quantity ?? 0,
      price: price ?? 0,
      ...(splitRatio !== null && splitRatio > 0 ? { splitRatio } : {}),
      date: date.slice(0, 10),
      commission,
      currency,
      ...(notes ? { notes } : {}),
    });
  }

  // 2. Monedă afișare
  const displayCurrency = asCurrency(d.displayCurrency, 'USD');

  // 3. Alerte de preț
  const priceAlerts: PriceAlert[] = [];
  if (d.priceAlerts !== undefined) {
    if (!Array.isArray(d.priceAlerts)) {
      return { ok: false, error: 'Câmpul priceAlerts este invalid.' };
    }
    for (let i = 0; i < d.priceAlerts.length; i++) {
      const a = d.priceAlerts[i];
      if (!isPlainRecord(a)) {
        return { ok: false, error: `Alerta #${i + 1} este invalidă.` };
      }
      const id = asBoundedString(a.id, 80);
      const ticker = asBoundedString(a.ticker, 16).toUpperCase();
      const condition = VALID_ALERT_CONDITIONS.has(a.condition as PriceAlertCondition)
        ? (a.condition as PriceAlertCondition)
        : null;
      const targetPrice = asFiniteNumber(a.targetPrice);
      if (!id || !TICKER_RE.test(ticker) || !condition || targetPrice === null || targetPrice < 0) {
        return { ok: false, error: `Alerta #${i + 1} conține valori invalide.` };
      }
      const note = asBoundedString(a.note, 300);
      priceAlerts.push({
        id,
        ticker,
        condition,
        targetPrice,
        currency: asCurrency(a.currency, 'USD'),
        active: typeof a.active === 'boolean' ? a.active : true,
        ...(note ? { note } : {}),
        createdAt: asBoundedString(a.createdAt, 40) || new Date().toISOString(),
        acknowledgedAt:
          typeof a.acknowledgedAt === 'string' ? a.acknowledgedAt.slice(0, 40) : null,
      });
    }
  }

  // 4. Jurnal de decizii
  const decisionJournals: Record<string, DecisionJournalEntry> = {};
  if (d.decisionJournals !== undefined) {
    if (!isPlainRecord(d.decisionJournals)) {
      return { ok: false, error: 'Câmpul decisionJournals este invalid.' };
    }
    for (const [txId, val] of Object.entries(d.decisionJournals)) {
      if (!isPlainRecord(val)) continue;
      const emotion = VALID_EMOTIONS.has(val.emotion as DecisionEmotion)
        ? (val.emotion as DecisionEmotion)
        : 'neutru';
      const tp = val.targetPrice === null ? null : asFiniteNumber(val.targetPrice);
      decisionJournals[txId.slice(0, 80)] = {
        transactionId: asBoundedString(val.transactionId, 80) || txId.slice(0, 80),
        reason: asBoundedString(val.reason, 1000),
        targetPrice: tp !== null && tp > 0 ? tp : null,
        targetCurrency: asCurrency(val.targetCurrency, 'USD'),
        risks: asBoundedString(val.risks, 1000),
        emotion,
        updatedAt: asBoundedString(val.updatedAt, 40) || new Date().toISOString(),
      };
    }
  }

  // 5. Watchlist
  const watchlist: WatchlistItem[] = [];
  if (d.watchlist !== undefined) {
    if (!Array.isArray(d.watchlist)) {
      return { ok: false, error: 'Câmpul watchlist este invalid.' };
    }
    for (const w of d.watchlist) {
      if (!isPlainRecord(w)) continue;
      const id = asBoundedString(w.id, 80);
      const ticker = asBoundedString(w.ticker, 16).toUpperCase();
      if (!id || !TICKER_RE.test(ticker)) continue;
      const tp = w.targetPrice === null ? null : asFiniteNumber(w.targetPrice);
      watchlist.push({
        id,
        ticker,
        targetPrice: tp !== null && tp > 0 ? tp : null,
        targetCurrency: asCurrency(w.targetCurrency, 'USD'),
        notes: asBoundedString(w.notes, 600),
        createdAt: asBoundedString(w.createdAt, 40) || new Date().toISOString(),
        updatedAt: asBoundedString(w.updatedAt, 40) || new Date().toISOString(),
      });
    }
  }

  // 6. Teze de investiții
  const investmentTheses: InvestmentThesis[] = [];
  if (d.investmentTheses !== undefined) {
    if (!Array.isArray(d.investmentTheses)) {
      return { ok: false, error: 'Câmpul investmentTheses este invalid.' };
    }
    for (const th of d.investmentTheses) {
      if (!isPlainRecord(th)) continue;
      const id = asBoundedString(th.id, 80);
      const ticker = asBoundedString(th.ticker, 16).toUpperCase();
      if (!id || !TICKER_RE.test(ticker)) continue;
      const base = isPlainRecord(th.baselineSnapshot) ? th.baselineSnapshot : {};
      investmentTheses.push({
        id,
        ticker,
        title: asBoundedString(th.title, 200),
        buyReason: asBoundedString(th.buyReason, 1500),
        invalidationCriteria: asBoundedString(th.invalidationCriteria, 1500),
        targetHorizon: asBoundedString(th.targetHorizon, 60) || '3–5 ani',
        createdAt: asBoundedString(th.createdAt, 40) || new Date().toISOString(),
        baselineSnapshot: {
          price: asFiniteNumber(base.price),
          currency: asCurrency(base.currency, 'USD'),
          pe: asFiniteNumber(base.pe),
          netMargin: asFiniteNumber(base.netMargin),
          debtToEquity: asFiniteNumber(base.debtToEquity),
          dividendYield: asFiniteNumber(base.dividendYield),
          latestRevenue: asFiniteNumber(base.latestRevenue),
          capturedAt: asBoundedString(base.capturedAt, 40) || new Date().toISOString(),
        },
        lastCheckedAt: typeof th.lastCheckedAt === 'string' ? th.lastCheckedAt.slice(0, 40) : null,
        lastStatus: VALID_THESIS_STATUSES.has(th.lastStatus as InvestmentThesisStatus)
          ? (th.lastStatus as InvestmentThesisStatus)
          : undefined,
        lastCheckSummary:
          typeof th.lastCheckSummary === 'string' ? th.lastCheckSummary.slice(0, 1000) : null,
      });
    }
  }

  // 7. Checklist confirmations
  const checklistConfirmations: Record<string, Record<string, boolean>> = {};
  if (isPlainRecord(d.checklistConfirmations)) {
    for (const [tickerKey, items] of Object.entries(d.checklistConfirmations)) {
      if (!isPlainRecord(items)) continue;
      const cleanMap: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(items)) {
        if (typeof v === 'boolean') cleanMap[k.slice(0, 60)] = v;
      }
      checklistConfirmations[tickerKey.slice(0, 16).toUpperCase()] = cleanMap;
    }
  }

  // 8. Praguri concentrare
  const rawThresholds = isPlainRecord(d.concentrationThresholds) ? d.concentrationThresholds : {};
  const maxComp = asFiniteNumber(rawThresholds.maxCompanyPercent);
  const maxSect = asFiniteNumber(rawThresholds.maxSectorPercent);
  const maxCtry = asFiniteNumber(rawThresholds.maxCountryPercent);
  const concentrationThresholds: ConcentrationThresholds = {
    maxCompanyPercent: maxComp !== null && maxComp >= 1 && maxComp <= 100 ? maxComp : 25,
    maxSectorPercent: maxSect !== null && maxSect >= 1 && maxSect <= 100 ? maxSect : 35,
    maxCountryPercent: maxCtry !== null && maxCtry >= 1 && maxCtry <= 100 ? maxCtry : 60,
  };

  // 9. Ținte rebalansare
  const rebalanceTargets: Record<string, number> = {};
  if (isPlainRecord(d.rebalanceTargets)) {
    for (const [tickerKey, v] of Object.entries(d.rebalanceTargets)) {
      const num = asFiniteNumber(v);
      if (num !== null && num >= 0 && num <= 100) {
        rebalanceTargets[tickerKey.slice(0, 16).toUpperCase()] = num;
      }
    }
  }

  // 10. Configurare impozite dividende
  const dividendTaxConfig: DividendTaxConfig = { ...DEFAULT_DIVIDEND_TAX_CONFIG };
  if (isPlainRecord(d.dividendTaxConfig)) {
    for (const [country, rule] of Object.entries(d.dividendTaxConfig)) {
      if (!isPlainRecord(rule)) continue;
      const wh = asFiniteNumber(rule.withholdingTaxPercent);
      const ro = asFiniteNumber(rule.romaniaTaxPercent);
      dividendTaxConfig[country.slice(0, 60)] = {
        country: country.slice(0, 60),
        withholdingTaxPercent:
          wh !== null && wh >= 0 && wh <= 100
            ? wh
            : (DEFAULT_DIVIDEND_TAX_CONFIG[country]?.withholdingTaxPercent ?? 15),
        romaniaTaxPercent:
          ro !== null && ro >= 0 && ro <= 100
            ? ro
            : (DEFAULT_DIVIDEND_TAX_CONFIG[country]?.romaniaTaxPercent ?? 0),
      };
    }
  }

  // 11. Lecții finalizate
  const completedLessons = Array.isArray(d.completedLessons)
    ? Array.from(
        new Set(
          d.completedLessons
            .filter((x): x is string => typeof x === 'string')
            .map((x) => x.trim().slice(0, 80))
            .filter(Boolean),
        ),
      )
    : [];

  const cleanData: InvestMindBackupData = {
    ...(portfolios ? { portfolios } : {}),
    transactions,
    displayCurrency,
    priceAlerts,
    decisionJournals,
    watchlist,
    investmentTheses,
    checklistConfirmations,
    concentrationThresholds,
    rebalanceTargets,
    dividendTaxConfig,
    completedLessons,
  };

  return {
    ok: true,
    data: cleanData,
    exportedAt: asBoundedString(parsed.exportedAt, 40) || new Date().toISOString(),
    counts: {
      transactions: transactions.length,
      alerts: priceAlerts.length,
      watchlist: watchlist.length,
      journals: Object.keys(decisionJournals).length,
      theses: investmentTheses.length,
    },
  };
}
