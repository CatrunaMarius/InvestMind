/**
 * Logică pură pentru Screener-ul de acțiuni InvestMind:
 * Filtrare după P/E, randament dividend, creștere venituri YoY, datorie/capital, sector și țară,
 * plus sortare multi-criteriu.
 */
import type { CompanyProfile, CompanySeekingAlphaSupplement, ScreenerFilters } from '../types/finance';

export type ScreenerSortKey =
  | 'ticker'
  | 'currentPrice'
  | 'marketCapBillions'
  | 'pe'
  | 'dividendYield'
  | 'revenueGrowthPercent'
  | 'debtToEquity'
  | 'roe';

export interface ScreenerRow {
  company: CompanyProfile;
  revenueGrowthPercent: number | null;
  dailyChangePercent: number | null;
  inWatchlist: boolean;
}

export const DEFAULT_SCREENER_FILTERS: ScreenerFilters = {
  search: '',
  sector: 'ALL',
  country: 'ALL',
  peMin: '',
  peMax: '',
  dividendYieldMin: '',
  revenueGrowthMin: '',
  debtToEquityMax: '',
  onlyDividendPayers: false,
  onlyWatchlist: false,
  assetType: 'ALL',
  minGrowthYears: '',
  maxPayoutRatio: '',
  dividendChangeStatus: 'ALL',
};

export const DIVIDEND_SCREENER_PRESET: ScreenerFilters = {
  ...DEFAULT_SCREENER_FILTERS,
  onlyDividendPayers: true,
  dividendYieldMin: '2.0',
  minGrowthYears: '5',
  maxPayoutRatio: '80',
};

/**
 * Calculează creșterea procentuală a veniturilor pe ultimul an disponibil din situațiile financiare.
 */
export function computeLatestRevenueGrowthPercent(company: CompanyProfile): number | null {
  const valid = [...company.financials]
    .filter((row) => row.revenue !== null && row.revenue > 0)
    .sort((a, b) => a.year - b.year);
  if (valid.length < 2) return null;
  const prev = valid[valid.length - 2].revenue!;
  const latest = valid[valid.length - 1].revenue!;
  if (prev <= 0) return null;
  return ((latest - prev) / prev) * 100;
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

/**
 * Filtrează și sortează lista de companii conform criteriilor selectate în Screener.
 */
export function runScreener(
  companies: CompanyProfile[],
  filters: ScreenerFilters,
  options: {
    watchlistTickers?: Set<string>;
    supplementsByTicker?: Record<string, CompanySeekingAlphaSupplement>;
    sortKey?: ScreenerSortKey;
    sortDir?: 'asc' | 'desc';
  } = {},
): ScreenerRow[] {
  const watchlistSet = options.watchlistTickers ?? new Set<string>();
  const supplementsByTicker = options.supplementsByTicker ?? {};
  const peMin = parseOptionalNumber(filters.peMin);
  const peMax = parseOptionalNumber(filters.peMax);
  const yieldMin = parseOptionalNumber(filters.dividendYieldMin);
  const growthMin = parseOptionalNumber(filters.revenueGrowthMin);
  const debtMax = parseOptionalNumber(filters.debtToEquityMax);
  const minGrowthYears = parseOptionalNumber(filters.minGrowthYears);
  const maxPayoutRatio = parseOptionalNumber(filters.maxPayoutRatio);
  const assetTypeFilter = filters.assetType ?? 'ALL';
  const divChangeFilter = filters.dividendChangeStatus ?? 'ALL';
  const q = filters.search.trim().toLowerCase();

  const rows: ScreenerRow[] = companies
    .map((company) => {
      const revenueGrowthPercent = computeLatestRevenueGrowthPercent(company);
      const dailyChangePercent =
        company.previousClose > 0
          ? ((company.currentPrice - company.previousClose) / company.previousClose) * 100
          : null;
      const inWatchlist = watchlistSet.has(company.ticker.toUpperCase());
      return { company, revenueGrowthPercent, dailyChangePercent, inWatchlist };
    })
    .filter((row) => {
      const { company, revenueGrowthPercent, inWatchlist } = row;
      if (q) {
        const match =
          company.ticker.toLowerCase().includes(q) ||
          company.name.toLowerCase().includes(q) ||
          company.sector.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filters.sector !== 'ALL' && company.sector !== filters.sector) return false;
      if (filters.country !== 'ALL' && company.country !== filters.country) return false;
      if (assetTypeFilter !== 'ALL' && (company.assetType ?? 'Acțiune') !== assetTypeFilter) {
        return false;
      }
      if (filters.onlyWatchlist && !inWatchlist) return false;
      if (filters.onlyDividendPayers && !company.dividend.paysDividend) return false;

      if (peMin !== null) {
        if (company.fundamentals.pe === null || company.fundamentals.pe < peMin) return false;
      }
      if (peMax !== null) {
        if (company.fundamentals.pe === null || company.fundamentals.pe > peMax) return false;
      }
      if (yieldMin !== null) {
        const y = company.dividend.paysDividend ? (company.dividend.yieldPercent ?? 0) : 0;
        if (y < yieldMin) return false;
      }
      if (growthMin !== null) {
        if (revenueGrowthPercent === null || revenueGrowthPercent < growthMin) return false;
      }
      if (debtMax !== null) {
        if (company.fundamentals.debtToEquity === null || company.fundamentals.debtToEquity > debtMax) {
          return false;
        }
      }
      if (minGrowthYears !== null) {
        const years = company.dividend.paysDividend
          ? (company.dividend.consecutiveGrowthYears ?? 0)
          : 0;
        if (years < minGrowthYears) return false;
      }
      if (maxPayoutRatio !== null) {
        if (
          !company.dividend.paysDividend ||
          company.dividend.payoutRatio === null ||
          company.dividend.payoutRatio > maxPayoutRatio
        ) {
          return false;
        }
      }
      if (divChangeFilter !== 'ALL') {
        const change = supplementsByTicker[company.ticker]?.dividendChange?.changeType;
        if (divChangeFilter === 'crescut' && change !== 'crescut') return false;
        if (divChangeFilter === 'taiat_suspendat' && change !== 'taiat' && change !== 'suspendat') {
          return false;
        }
      }
      return true;
    });

  const sortKey = options.sortKey ?? 'marketCapBillions';
  const sortDir = options.sortDir ?? 'desc';

  rows.sort((a, b) => {
    const getVal = (r: ScreenerRow): number | string | null => {
      switch (sortKey) {
        case 'ticker':
          return r.company.ticker;
        case 'currentPrice':
          return r.company.currentPrice;
        case 'marketCapBillions':
          return r.company.marketCapBillions;
        case 'pe':
          return r.company.fundamentals.pe;
        case 'dividendYield':
          return r.company.dividend.paysDividend ? r.company.dividend.yieldPercent : 0;
        case 'revenueGrowthPercent':
          return r.revenueGrowthPercent;
        case 'debtToEquity':
          return r.company.fundamentals.debtToEquity;
        case 'roe':
          return r.company.fundamentals.roe;
      }
    };

    const va = getVal(a);
    const vb = getVal(b);

    if (typeof va === 'string' && typeof vb === 'string') {
      return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
    }

    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;

    const na = Number(va);
    const nb = Number(vb);
    return sortDir === 'asc' ? na - nb : nb - na;
  });

  return rows;
}
