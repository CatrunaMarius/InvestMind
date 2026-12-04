/**
 * Strat de persistență locală (localStorage) pentru InvestMind.
 * Păstrează tranzacțiile portofoliului, preferința de temă/monedă, progresul lecțiilor
 * și setările AI (cheile API sunt păstrate strict local în browser, niciodată în cod sau loguri).
 */
import { SEED_PORTFOLIOS, SEED_TRANSACTIONS } from '../../data/seedPortfolio';
import type {
  ConcentrationThresholds,
  CurrencyCode,
  DecisionJournalEntry,
  DividendTaxConfig,
  InvestmentThesis,
  PortfolioAccount,
  PriceAlert,
  Transaction,
  WatchlistItem,
} from '../../types/finance';
import { DEFAULT_DIVIDEND_TAX_CONFIG } from '../../utils/dividendCalc';
import { SEED_PRICE_ALERTS } from '../../utils/priceAlerts';
import type { AiSettings } from '../ai/types';
import { AI_PROVIDER_DESCRIPTORS } from '../ai/adapters';

const KEYS = {
  PORTFOLIOS: 'investmind_portfolios_v1',
  ACTIVE_PORTFOLIO: 'investmind_active_portfolio_v1',
  TRANSACTIONS: 'investmind_transactions_v1',
  CURRENCY: 'investmind_display_currency_v1',
  THEME: 'investmind_theme_v1',
  COMPLETED_LESSONS: 'investmind_completed_lessons_v1',
  AI_SETTINGS: 'investmind_ai_settings_v1',
  PRICE_ALERTS: 'investmind_price_alerts_v1',
  CONCENTRATION_THRESHOLDS: 'investmind_concentration_thresholds_v1',
  REBALANCE_TARGETS: 'investmind_rebalance_targets_v1',
  DIVIDEND_TAX_CONFIG: 'investmind_dividend_tax_config_v1',
  DIVIDEND_COMMISSION_PERCENT: 'investmind_dividend_commission_pct_v1',
  INVESTMENT_THESES: 'investmind_investment_theses_v1',
  CHECKLIST_CONFIRMATIONS: 'investmind_prebuy_checklists_v1',
  DECISION_JOURNAL: 'investmind_decision_journal_v1',
  WATCHLIST: 'investmind_watchlist_v1',
};

export function loadPortfolios(): PortfolioAccount[] {
  try {
    const raw = localStorage.getItem(KEYS.PORTFOLIOS);
    if (!raw) {
      localStorage.setItem(KEYS.PORTFOLIOS, JSON.stringify(SEED_PORTFOLIOS));
      return SEED_PORTFOLIOS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return SEED_PORTFOLIOS;
    }
    return parsed as PortfolioAccount[];
  } catch {
    return SEED_PORTFOLIOS;
  }
}

export function savePortfolios(portfolios: PortfolioAccount[]): void {
  try {
    localStorage.setItem(KEYS.PORTFOLIOS, JSON.stringify(portfolios));
  } catch {
    // noop
  }
}

export function loadActivePortfolioId(): string {
  try {
    const val = localStorage.getItem(KEYS.ACTIVE_PORTFOLIO);
    return val && val.trim().length > 0 ? val.trim() : 'ALL';
  } catch {
    return 'ALL';
  }
}

export function saveActivePortfolioId(portfolioId: string): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_PORTFOLIO, portfolioId || 'ALL');
  } catch {
    // noop
  }
}

export function loadDividendCommissionPercent(): number {
  try {
    const raw = localStorage.getItem(KEYS.DIVIDEND_COMMISSION_PERCENT);
    if (!raw) return 0;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 && num <= 25 ? num : 0;
  } catch {
    return 0;
  }
}

export function saveDividendCommissionPercent(pct: number): void {
  try {
    const safe = Number.isFinite(pct) ? Math.max(0, Math.min(25, pct)) : 0;
    localStorage.setItem(KEYS.DIVIDEND_COMMISSION_PERCENT, String(safe));
  } catch {
    // noop
  }
}

export function loadTransactions(): Transaction[] {
  try {
    const raw = localStorage.getItem(KEYS.TRANSACTIONS);
    if (!raw) {
      localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(SEED_TRANSACTIONS));
      return SEED_TRANSACTIONS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Transaction[]) : SEED_TRANSACTIONS;
  } catch {
    return SEED_TRANSACTIONS;
  }
}

export function saveTransactions(transactions: Transaction[]): void {
  try {
    localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(transactions));
  } catch {
    // Ignoră erorile de cotă storage fără a bloca UI-ul
  }
}

export function loadDisplayCurrency(): CurrencyCode {
  try {
    const val = localStorage.getItem(KEYS.CURRENCY);
    if (val === 'USD' || val === 'EUR' || val === 'RON') return val;
    return 'USD';
  } catch {
    return 'USD';
  }
}

export function saveDisplayCurrency(currency: CurrencyCode): void {
  try {
    localStorage.setItem(KEYS.CURRENCY, currency);
  } catch {
    // noop
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(KEYS.THEME);
    if (val === 'dark' || val === 'light') return val;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // noop
  }
}

export function loadCompletedLessons(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.COMPLETED_LESSONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCompletedLessons(ids: string[]): void {
  try {
    localStorage.setItem(KEYS.COMPLETED_LESSONS, JSON.stringify(ids));
  } catch {
    // noop
  }
}

export function getDefaultAiSettings(): AiSettings {
  return {
    activeProvider: 'gemini_server',
    models: {
      gemini_server: AI_PROVIDER_DESCRIPTORS.gemini_server.defaultModel,
      gemini_direct: AI_PROVIDER_DESCRIPTORS.gemini_direct.defaultModel,
      anthropic: AI_PROVIDER_DESCRIPTORS.anthropic.defaultModel,
      openai: AI_PROVIDER_DESCRIPTORS.openai.defaultModel,
      grok: AI_PROVIDER_DESCRIPTORS.grok.defaultModel,
      local_openai: AI_PROVIDER_DESCRIPTORS.local_openai.defaultModel,
    },
    localBaseUrl: AI_PROVIDER_DESCRIPTORS.local_openai.defaultBaseUrl ?? 'http://localhost:11434/v1',
    localCompactMode: true,
    localMaxContextChars: 3200,
  };
}

export function loadAiSettings(): AiSettings {
  const defaults = getDefaultAiSettings();
  try {
    const raw = localStorage.getItem(KEYS.AI_SETTINGS);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AiSettings> & { apiKeys?: unknown };
    const sanitized: AiSettings = {
      activeProvider: parsed.activeProvider ?? defaults.activeProvider,
      models: { ...defaults.models, ...(parsed.models ?? {}) },
      localBaseUrl: parsed.localBaseUrl || defaults.localBaseUrl,
      localCompactMode:
        typeof parsed.localCompactMode === 'boolean'
          ? parsed.localCompactMode
          : defaults.localCompactMode,
      localMaxContextChars:
        typeof parsed.localMaxContextChars === 'number' && parsed.localMaxContextChars >= 1200
          ? parsed.localMaxContextChars
          : defaults.localMaxContextChars,
    };
    // Curățăm automat eventualele chei în clar rămase din versiuni anterioare
    if (parsed && 'apiKeys' in parsed) {
      localStorage.setItem(KEYS.AI_SETTINGS, JSON.stringify(sanitized));
    }
    return sanitized;
  } catch {
    return defaults;
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    const clean: AiSettings = {
      activeProvider: settings.activeProvider,
      models: { ...settings.models },
      localBaseUrl: settings.localBaseUrl,
      localCompactMode: settings.localCompactMode,
      localMaxContextChars: settings.localMaxContextChars,
    };
    localStorage.setItem(KEYS.AI_SETTINGS, JSON.stringify(clean));
  } catch {
    // noop
  }
}

export function loadPriceAlerts(): PriceAlert[] {
  try {
    const raw = localStorage.getItem(KEYS.PRICE_ALERTS);
    if (!raw) {
      localStorage.setItem(KEYS.PRICE_ALERTS, JSON.stringify(SEED_PRICE_ALERTS));
      return SEED_PRICE_ALERTS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PriceAlert[]) : SEED_PRICE_ALERTS;
  } catch {
    return SEED_PRICE_ALERTS;
  }
}

export function savePriceAlerts(alerts: PriceAlert[]): void {
  try {
    localStorage.setItem(KEYS.PRICE_ALERTS, JSON.stringify(alerts));
  } catch {
    // noop
  }
}

export const DEFAULT_CONCENTRATION_THRESHOLDS: ConcentrationThresholds = {
  maxCompanyPercent: 25,
  maxSectorPercent: 35,
  maxCountryPercent: 60,
};

export function loadConcentrationThresholds(): ConcentrationThresholds {
  try {
    const raw = localStorage.getItem(KEYS.CONCENTRATION_THRESHOLDS);
    if (!raw) return DEFAULT_CONCENTRATION_THRESHOLDS;
    const parsed = JSON.parse(raw) as Partial<ConcentrationThresholds>;
    return {
      maxCompanyPercent:
        typeof parsed.maxCompanyPercent === 'number' && parsed.maxCompanyPercent > 0
          ? parsed.maxCompanyPercent
          : DEFAULT_CONCENTRATION_THRESHOLDS.maxCompanyPercent,
      maxSectorPercent:
        typeof parsed.maxSectorPercent === 'number' && parsed.maxSectorPercent > 0
          ? parsed.maxSectorPercent
          : DEFAULT_CONCENTRATION_THRESHOLDS.maxSectorPercent,
      maxCountryPercent:
        typeof parsed.maxCountryPercent === 'number' && parsed.maxCountryPercent > 0
          ? parsed.maxCountryPercent
          : DEFAULT_CONCENTRATION_THRESHOLDS.maxCountryPercent,
    };
  } catch {
    return DEFAULT_CONCENTRATION_THRESHOLDS;
  }
}

export function saveConcentrationThresholds(thresholds: ConcentrationThresholds): void {
  try {
    localStorage.setItem(KEYS.CONCENTRATION_THRESHOLDS, JSON.stringify(thresholds));
  } catch {
    // noop
  }
}

export function loadRebalanceTargets(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEYS.REBALANCE_TARGETS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveRebalanceTargets(targets: Record<string, number>): void {
  try {
    localStorage.setItem(KEYS.REBALANCE_TARGETS, JSON.stringify(targets));
  } catch {
    // noop
  }
}

export function loadDividendTaxConfig(): DividendTaxConfig {
  const defaults: DividendTaxConfig = { ...DEFAULT_DIVIDEND_TAX_CONFIG };
  try {
    const raw = localStorage.getItem(KEYS.DIVIDEND_TAX_CONFIG);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const merged: DividendTaxConfig = { ...defaults };
    for (const [country, val] of Object.entries(parsed)) {
      if (val && typeof val === 'object') {
        const rec = val as Record<string, unknown>;
        const wh =
          typeof rec.withholdingTaxPercent === 'number' &&
          Number.isFinite(rec.withholdingTaxPercent) &&
          rec.withholdingTaxPercent >= 0
            ? Math.min(100, rec.withholdingTaxPercent)
            : (defaults[country]?.withholdingTaxPercent ?? 15);
        const ro =
          typeof rec.romaniaTaxPercent === 'number' &&
          Number.isFinite(rec.romaniaTaxPercent) &&
          rec.romaniaTaxPercent >= 0
            ? Math.min(100, rec.romaniaTaxPercent)
            : (defaults[country]?.romaniaTaxPercent ?? 0);
        merged[country] = {
          country,
          withholdingTaxPercent: wh,
          romaniaTaxPercent: ro,
        };
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveDividendTaxConfig(config: DividendTaxConfig): void {
  try {
    localStorage.setItem(KEYS.DIVIDEND_TAX_CONFIG, JSON.stringify(config));
  } catch {
    // noop
  }
}

export const SEED_INVESTMENT_THESES: InvestmentThesis[] = [
  {
    id: 'thesis-msft-seed',
    ticker: 'MSFT',
    title: 'Compounder Cloud & AI cu marje operaționale ridicate',
    buyReason:
      'Adoptarea Azure și a suitei Enterprise susține creșterea veniturilor recurente cu marjă netă peste 30% și bilanț solid.',
    invalidationCriteria:
      'Scăderea marjei nete sub 28%, creșterea datoriei nete peste 1,5x capitalul propriu sau încetinirea creșterii veniturilor sub 5%.',
    targetHorizon: '5+ ani',
    createdAt: '2026-08-10T10:00:00Z',
    baselineSnapshot: {
      price: 402.0,
      currency: 'USD',
      pe: 31.5,
      netMargin: 34.2,
      debtToEquity: 0.38,
      dividendYield: 0.8,
      latestRevenue: 245122,
      capturedAt: '2026-08-10T10:00:00Z',
    },
  },
  {
    id: 'thesis-tlv-seed',
    ticker: 'TLV.RO',
    title: 'Lider bancar local cu ROE ridicat și dividende recurente',
    buyReason:
      'Cotă de piață solidă în România, profitabilitate peste 20% ROE și distribuție constantă de dividende pentru investitorii BVB.',
    invalidationCriteria:
      'Scăderea ROE sub 14%, creșterea semnificativă a creditelor neperformante sau suspendarea dividendului fără motiv de capitalizare.',
    targetHorizon: '3–5 ani',
    createdAt: '2026-09-05T10:00:00Z',
    baselineSnapshot: {
      price: 26.8,
      currency: 'RON',
      pe: 7.4,
      netMargin: 38.5,
      debtToEquity: null,
      dividendYield: 5.1,
      latestRevenue: 8100,
      capturedAt: '2026-09-05T10:00:00Z',
    },
  },
];

export function loadInvestmentTheses(): InvestmentThesis[] {
  try {
    const raw = localStorage.getItem(KEYS.INVESTMENT_THESES);
    if (!raw) {
      localStorage.setItem(KEYS.INVESTMENT_THESES, JSON.stringify(SEED_INVESTMENT_THESES));
      return SEED_INVESTMENT_THESES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InvestmentThesis[]) : SEED_INVESTMENT_THESES;
  } catch {
    return SEED_INVESTMENT_THESES;
  }
}

export function saveInvestmentTheses(theses: InvestmentThesis[]): void {
  try {
    localStorage.setItem(KEYS.INVESTMENT_THESES, JSON.stringify(theses));
  } catch {
    // noop
  }
}

export function loadChecklistConfirmations(): Record<string, Record<string, boolean>> {
  try {
    const raw = localStorage.getItem(KEYS.CHECKLIST_CONFIRMATIONS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, boolean>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveChecklistConfirmations(
  map: Record<string, Record<string, boolean>>,
): void {
  try {
    localStorage.setItem(KEYS.CHECKLIST_CONFIRMATIONS, JSON.stringify(map));
  } catch {
    // noop
  }
}

export const SEED_DECISION_JOURNAL: Record<string, DecisionJournalEntry> = {
  'tx-seed-1': {
    transactionId: 'tx-seed-1',
    reason:
      'Ecosistem solid cu venituri recurente din servicii și așteptări mari privind ciclul de upgrade AI.',
    targetPrice: 315,
    targetCurrency: 'USD',
    risks: 'Multiplu P/E peste 34x și încetinirea vânzărilor iPhone pe piața din China.',
    emotion: 'incredere_ridicata',
    updatedAt: '2025-03-14T11:30:00Z',
  },
  'tx-seed-2': {
    transactionId: 'tx-seed-2',
    reason:
      'Creștere disciplinată a segmentului Azure, marjă netă peste 35% și datorie netă redusă.',
    targetPrice: 440,
    targetCurrency: 'USD',
    risks: 'Cheltuieli de capital (CapEx) ridicate pentru infrastructura cloud.',
    emotion: 'calm_analitic',
    updatedAt: '2025-05-20T14:15:00Z',
  },
  'tx-seed-3': {
    transactionId: 'tx-seed-3',
    reason:
      'Poziție defensivă în sănătate cu flux de numerar stabil și peste 60 de ani de creștere a dividendului.',
    targetPrice: 165,
    targetCurrency: 'USD',
    risks: 'Expirări de brevete farmaceutice și litigii în desfășurare.',
    emotion: 'calm_analitic',
    updatedAt: '2025-07-08T09:45:00Z',
  },
  'tx-seed-4': {
    transactionId: 'tx-seed-4',
    reason:
      'Am intrat rapid după ce am văzut discuții optimiste despre dividendul lunar și randamentul peste 5%.',
    targetPrice: 72,
    targetCurrency: 'USD',
    risks: 'Sensibilitate ridicată a REIT-urilor la menținerea dobânzilor sus.',
    emotion: 'fomo',
    updatedAt: '2025-09-10T16:10:00Z',
  },
  'tx-seed-5': {
    transactionId: 'tx-seed-5',
    reason:
      'Poziție strategică în litografie EUV cu marje brute ridicate și cerere structurală din semiconductori.',
    targetPrice: 760,
    targetCurrency: 'EUR',
    risks: 'Restricții de export geopolitice și ciclicitatea comenzilor de echipamente.',
    emotion: 'calm_analitic',
    updatedAt: '2026-01-16T10:20:00Z',
  },
  'tx-seed-6': {
    transactionId: 'tx-seed-6',
    reason:
      'Evaluare atractivă (P/E ~7,4x) cu ROE peste 20% și dividende recurente la Bursa de Valori București.',
    targetPrice: 29.5,
    targetCurrency: 'RON',
    risks: 'Modificări fiscale în sectorul bancar și scăderea marjelor la reducerea dobânzilor.',
    emotion: 'neutru',
    updatedAt: '2026-02-11T12:00:00Z',
  },
};

export function loadDecisionJournal(): Record<string, DecisionJournalEntry> {
  try {
    const raw = localStorage.getItem(KEYS.DECISION_JOURNAL);
    if (!raw) {
      localStorage.setItem(KEYS.DECISION_JOURNAL, JSON.stringify(SEED_DECISION_JOURNAL));
      return SEED_DECISION_JOURNAL;
    }
    const parsed = JSON.parse(raw) as Record<string, DecisionJournalEntry>;
    return parsed && typeof parsed === 'object' ? parsed : SEED_DECISION_JOURNAL;
  } catch {
    return SEED_DECISION_JOURNAL;
  }
}

export function saveDecisionJournal(entries: Record<string, DecisionJournalEntry>): void {
  try {
    localStorage.setItem(KEYS.DECISION_JOURNAL, JSON.stringify(entries));
  } catch {
    // noop
  }
}

export const SEED_WATCHLIST: WatchlistItem[] = [
  {
    id: 'watch-KO',
    ticker: 'KO',
    targetPrice: 60.0,
    targetCurrency: 'USD',
    notes: 'Dividend King defensiv; interesant pentru acumulare dacă randamentul urcă spre 3,2%+.',
    createdAt: '2026-11-10T10:00:00Z',
    updatedAt: '2026-11-10T10:00:00Z',
  },
  {
    id: 'watch-SNN_RO',
    ticker: 'SNN.RO',
    targetPrice: 45.0,
    targetCurrency: 'RON',
    notes: 'Urmăresc evoluția prețului la energie și impactul investițiilor în reactorul 1.',
    createdAt: '2026-11-15T14:30:00Z',
    updatedAt: '2026-11-15T14:30:00Z',
  },
  {
    id: 'watch-AMZN',
    ticker: 'AMZN',
    targetPrice: 195.0,
    targetCurrency: 'USD',
    notes: 'Aștept o corecție moderată pe AWS / retail pentru intrare cu marjă de siguranță.',
    createdAt: '2026-11-22T09:15:00Z',
    updatedAt: '2026-11-22T09:15:00Z',
  },
];

export function loadWatchlist(): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(KEYS.WATCHLIST);
    if (!raw) {
      localStorage.setItem(KEYS.WATCHLIST, JSON.stringify(SEED_WATCHLIST));
      return SEED_WATCHLIST;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchlistItem[]) : SEED_WATCHLIST;
  } catch {
    return SEED_WATCHLIST;
  }
}

export function saveWatchlist(items: WatchlistItem[]): void {
  try {
    localStorage.setItem(KEYS.WATCHLIST, JSON.stringify(items));
  } catch {
    // noop
  }
}



