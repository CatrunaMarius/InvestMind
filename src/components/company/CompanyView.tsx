/**
 * Modulul 2: Pagina unei companii
 * Afișează cotația, graficul istoric (1L, 6L, 1A, 5A, MAX), capitalizarea, intervalul 52 săptămâni,
 * cei 10 indicatori fundamentali cu iconiță „?” educativă și situațiile financiare pe 4-5 ani.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  BookOpenText,
  Coins,
  ExternalLink,
  Newspaper,
  Scale,
  Search,
  Sparkles,
} from 'lucide-react';
import { INDICATOR_GUIDES } from '../../data/indicatorGuides';
import { MOCK_NEWS_BY_TICKER } from '../../data/mockNews';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../../data/seekingAlphaData';
import {
  summarizeAllCompanyNews,
  summarizeCompanyNewsItem,
  type NewsAiSummaryResult,
} from '../../services/ai/newsSummaryService';
import type {
  CompanyNewsItem,
  CompanyProfile,
  FundamentalMetrics,
  TimeframeKey,
} from '../../types/finance';
import {
  buildPeersComparison,
  computeDividendGrades,
  computeFactorGrades,
} from '../../utils/companyAnalysisCalc';
import {
  formatBillions,
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { sanitizeExternalHttpUrl } from '../../utils/urlSanitizer';
import {
  FinancialsChart,
  formatHistoryChartPoints,
  InteractiveLineChart,
} from '../common/Charts';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';
import { CompanyAiInsights } from './CompanyAiInsights';
import { CompanyEstimatesAndPeers } from './CompanyEstimatesAndPeers';
import { CompanyFactorGrades } from './CompanyFactorGrades';
import { CompanyIntrinsicValue } from './CompanyIntrinsicValue';
import { CompanyOwnershipAndSec } from './CompanyOwnershipAndSec';

interface CompanyViewProps {
  company: CompanyProfile | null;
  companies: CompanyProfile[];
  loading: boolean;
  error: string | null;
  isInWatchlist?: boolean;
  newsItems?: CompanyNewsItem[];
  onToggleWatchlist?: (company: CompanyProfile) => void;
  onSelectTicker: (ticker: string) => void;
  onSearchCompanies?: (query: string) => Promise<CompanyProfile[]>;
  onOpenDividends: () => void;
  onCreatePriceAlert?: (ticker: string) => void;
  onReadCompany?: (ticker: string) => void;
  onAskAiAboutCompany: (ticker: string) => void;
  onDevilsAdvocateCompany?: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

const TIMEFRAMES: TimeframeKey[] = ['1L', '6L', '1A', '5A', 'MAX'];

type CompanySubTab =
  | 'overview'
  | 'grades'
  | 'estimates_peers'
  | 'ownership_sec'
  | 'intrinsic'
  | 'ai_insights';

const COMPANY_SUB_TABS: Array<{ id: CompanySubTab; label: string }> = [
  { id: 'overview', label: 'Prezentare & Știri' },
  { id: 'grades', label: 'Note & Factori' },
  { id: 'estimates_peers', label: 'Estimări & Peers' },
  { id: 'ownership_sec', label: 'Acționariat & SEC' },
  { id: 'intrinsic', label: 'Valoare Intrinsecă (DCF/DDM)' },
  { id: 'ai_insights', label: 'AI Raport & Bull/Bear' },
];

function formatIndicatorValue(
  key: keyof FundamentalMetrics,
  val: number | null,
  currency: CompanyProfile['currency'],
): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return UNAVAILABLE_LABEL;
  }
  switch (key) {
    case 'roe':
    case 'roic':
    case 'netMargin':
      return `${formatNumber(val, 1)}%`;
    case 'freeCashFlow':
      return `${formatNumber(val, 2)} mld. ${currency}`;
    default:
      return `${formatNumber(val, 2)}x`;
  }
}

export function CompanyView({
  company,
  companies,
  loading,
  error,
  isInWatchlist = false,
  newsItems,
  onToggleWatchlist,
  onSelectTicker,
  onSearchCompanies,
  onOpenDividends,
  onCreatePriceAlert,
  onReadCompany,
  onAskAiAboutCompany,
  onDevilsAdvocateCompany,
  onExplain,
}: CompanyViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<CompanySubTab>('overview');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('1A');
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<CompanyProfile[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [newsSummaries, setNewsSummaries] = useState<Record<string, NewsAiSummaryResult>>({});
  const [loadingNewsId, setLoadingNewsId] = useState<string | null>(null);
  const [digestLoading, setDigestLoading] = useState(false);
  const [newsDigest, setNewsDigest] = useState<{
    overallSentiment: 'pozitiv' | 'neutru' | 'negativ';
    digest: string;
    poweredBy: 'gemini' | 'local';
  } | null>(null);

  useEffect(() => {
    setNewsSummaries({});
    setNewsDigest(null);
  }, [company?.ticker]);

  const companiesByTicker = useMemo(() => {
    const map: Record<string, CompanyProfile> = {};
    for (const c of companies) {
      map[c.ticker] = c;
    }
    return map;
  }, [companies]);

  const activeSupplement = company ? SEEKING_ALPHA_SUPPLEMENTS[company.ticker] ?? null : null;

  const factorGrades = useMemo(() => {
    if (!company) return null;
    return computeFactorGrades(company, companiesByTicker, activeSupplement);
  }, [company, companiesByTicker, activeSupplement]);

  const dividendGrades = useMemo(() => {
    if (!company) return null;
    return computeDividendGrades(company, companiesByTicker);
  }, [company, companiesByTicker]);

  const peers = useMemo(() => {
    if (!company) return [];
    return buildPeersComparison(company, companiesByTicker, SEEKING_ALPHA_SUPPLEMENTS);
  }, [company, companiesByTicker]);

  const resolvedNews: CompanyNewsItem[] = company
    ? newsItems ?? MOCK_NEWS_BY_TICKER[company.ticker] ?? []
    : [];

  const handleSummarizeNewsItem = async (item: CompanyNewsItem) => {
    if (!company) return;
    setLoadingNewsId(item.id);
    try {
      const result = await summarizeCompanyNewsItem(company.ticker, company.name, item);
      setNewsSummaries((prev) => ({ ...prev, [item.id]: result }));
    } finally {
      setLoadingNewsId(null);
    }
  };

  const handleSummarizeAllNews = async () => {
    if (!company || resolvedNews.length === 0) return;
    setDigestLoading(true);
    try {
      const digest = await summarizeAllCompanyNews(company.ticker, company.name, resolvedNews);
      setNewsDigest(digest);
    } finally {
      setDigestLoading(false);
    }
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = searchTerm.trim();
    if (!cleaned || !onSearchCompanies) return;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await onSearchCompanies(cleaned);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError(`Nu au fost găsite rezultate pentru „${cleaned}”.`);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Căutarea nu a putut fi executată.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Selector companie + căutare simbol + acțiuni contextuale */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="company-selector" className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Companie:
          </label>
          <select
            id="company-selector"
            value={company?.ticker ?? ''}
            onChange={(e) => onSelectTicker(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {companies.map((c) => (
              <option key={c.ticker} value={c.ticker}>
                {c.ticker} — {c.name} ({c.exchange})
              </option>
            ))}
          </select>

          {onSearchCompanies ? (
            <form onSubmit={(e) => void handleSearchSubmit(e)} className="flex items-center gap-1.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Caută ticker (ex. NVDA)..."
                  aria-label="Caută companie după simbol sau nume"
                  className="w-44 rounded-lg border border-slate-200 bg-white py-2 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none sm:w-52 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchTerm.trim()}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {searching ? 'Caut...' : 'Caută'}
              </button>
            </form>
          ) : null}
        </div>

        {company ? (
          <div className="flex flex-wrap items-center gap-2">
            {onToggleWatchlist ? (
              <button
                type="button"
                onClick={() => onToggleWatchlist(company)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  isInWatchlist
                    ? 'border-blue-600 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {isInWatchlist ? (
                  <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isInWatchlist ? 'În Watchlist' : '+ Watchlist'}</span>
              </button>
            ) : null}
            {onCreatePriceAlert ? (
              <button
                type="button"
                onClick={() => onCreatePriceAlert(company.ticker)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Alertă preț</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onOpenDividends}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Analiză dividende</span>
            </button>
            {onDevilsAdvocateCompany ? (
              <button
                type="button"
                onClick={() => onDevilsAdvocateCompany(company.ticker)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Avocatul diavolului</span>
              </button>
            ) : null}
            {onReadCompany ? (
              <button
                type="button"
                onClick={() => onReadCompany(company.ticker)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700"
              >
                <BookOpenText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Citește-mi compania</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onAskAiAboutCompany(company.ticker)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/80"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Întreabă AI</span>
            </button>
          </div>
        ) : null}
      </div>

      {searchError ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">{searchError}</p>
      ) : null}

      {searchResults.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Rezultate căutare ({searchResults.length}):</span>
            <button
              type="button"
              onClick={() => setSearchResults([])}
              className="text-blue-600 hover:underline dark:text-blue-400"
            >
              Închide
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {searchResults.map((item) => (
              <button
                key={item.ticker}
                type="button"
                onClick={() => {
                  onSelectTicker(item.ticker);
                  setSearchResults([]);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs transition-colors hover:border-blue-500 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-blue-950/40"
              >
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                  {item.ticker}
                </span>{' '}
                <span className="text-slate-700 dark:text-slate-200">{item.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      ) : null}

      {loading || !company ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Se încarcă datele companiei...
        </div>
      ) : (
        <>
          {/* Antet companie & preț */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {company.ticker}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{company.assetType ?? 'Acțiune'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{company.exchange}</span>
                  <span aria-hidden="true">·</span>
                  <span>{company.sector}</span>
                  <span aria-hidden="true">·</span>
                  <span>{company.country}</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {company.name}
                </h1>
                <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {company.descriptionRo}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <SourceAttribution source={company.source} lastUpdated={company.lastUpdated} />
                  {factorGrades ? (
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('grades')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                    >
                      <span>Notă Factori:</span>
                      <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono font-bold text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                        {factorGrades.overallGrade}
                      </span>
                    </button>
                  ) : null}
                  {dividendGrades ? (
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('grades')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                    >
                      <span>Notă Dividende:</span>
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {dividendGrades.available ? dividendGrades.overallGrade : UNAVAILABLE_LABEL}
                      </span>
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:min-w-[260px] dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Preț curent</span>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                      {formatMoney(company.currentPrice, company.currency)}
                    </span>
                    {company.previousClose > 0 ? (
                      (() => {
                        const diff = company.currentPrice - company.previousClose;
                        const pct = (diff / company.previousClose) * 100;
                        const up = diff >= 0;
                        return (
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              up ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {formatPercent(pct, 2, true)}
                          </span>
                        );
                      })()
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs dark:border-slate-700">
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-500 dark:text-slate-400">Capitalizare</span>
                      <ExplanationTrigger
                        termId="marketCap"
                        label="Capitalizare bursieră"
                        valueText={formatBillions(company.marketCapBillions, company.currency)}
                        onExplain={onExplain}
                      />
                    </div>
                    <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatBillions(company.marketCapBillions, company.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-500 dark:text-slate-400">Interval 52 săpt.</span>
                      <ExplanationTrigger
                        termId="week52Range"
                        label="Interval 52 săptămâni"
                        valueText={
                          company.week52Low !== null && company.week52High !== null
                            ? `${formatNumber(company.week52Low, 2)} – ${formatNumber(company.week52High, 2)} ${company.currency}`
                            : UNAVAILABLE_LABEL
                        }
                        onExplain={onExplain}
                      />
                    </div>
                    <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {company.week52Low !== null && company.week52High !== null
                        ? `${formatNumber(company.week52Low, 2)} – ${formatNumber(company.week52High, 2)}`
                        : UNAVAILABLE_LABEL}
                    </div>
                  </div>
                  <div className="col-span-2 flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-700">
                    <span className="text-slate-500 dark:text-slate-400">Raport financiar estimat</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {company.nextEarningsDate ? formatDateRo(company.nextEarningsDate) : UNAVAILABLE_LABEL}
                    </span>
                  </div>
                </div>

                {company.week52Low !== null &&
                company.week52High !== null &&
                company.week52High > company.week52Low ? (
                  <div>
                    <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className="absolute top-1/2 h-3 w-1.5 -translate-y-1/2 rounded-full bg-blue-600"
                        style={{
                          left: `calc(${Math.min(
                            100,
                            Math.max(
                              0,
                              ((company.currentPrice - company.week52Low) /
                                (company.week52High - company.week52Low)) *
                                100,
                            ),
                          )}% - 3px)`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {/* Navigare sub-module analiză companie */}
          <nav
            aria-label="Secțiuni analiză companie"
            className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            {COMPANY_SUB_TABS.map((tab) => {
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  aria-pressed={active}
                  className={`min-h-10 shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {activeSubTab === 'grades' && factorGrades && dividendGrades ? (
            <CompanyFactorGrades
              company={company}
              supplement={activeSupplement}
              factorGrades={factorGrades}
              dividendGrades={dividendGrades}
              onExplain={onExplain}
            />
          ) : null}

          {activeSubTab === 'estimates_peers' ? (
            <CompanyEstimatesAndPeers
              company={company}
              supplement={activeSupplement}
              peers={peers}
              onSelectTicker={onSelectTicker}
              onExplain={onExplain}
            />
          ) : null}

          {activeSubTab === 'ownership_sec' ? (
            <CompanyOwnershipAndSec
              company={company}
              supplement={activeSupplement}
              onExplain={onExplain}
            />
          ) : null}

          {activeSubTab === 'intrinsic' ? (
            <CompanyIntrinsicValue
              company={company}
              supplement={activeSupplement}
              onExplain={onExplain}
            />
          ) : null}

          {activeSubTab === 'ai_insights' && factorGrades ? (
            <CompanyAiInsights
              company={company}
              supplement={activeSupplement}
              factorGrades={factorGrades}
              onExplain={onExplain}
            />
          ) : null}

          {activeSubTab === 'overview' ? (
            <>

          {/* Grafic istoric preț */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Evoluția prețului ({company.ticker})
                  </h2>
                  <ExplanationTrigger
                    termId="priceHistoryChart"
                    label="Graficul de evoluție a prețului"
                    onExplain={onExplain}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Interval selectat: {timeframe}
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      timeframe === tf
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {tf === 'MAX' ? 'Max' : tf}
                  </button>
                ))}
              </div>
            </div>

            <InteractiveLineChart
              points={formatHistoryChartPoints(company.priceHistory[timeframe] ?? [])}
              currency={company.currency}
              primaryLabel={`Preț ${company.ticker}`}
              height={240}
              emptyText="Seria istorică de preț este indisponibilă pentru acest interval."
            />
          </section>

          {/* Indicatori fundamentali cu buton "?" */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Indicatori fundamentali
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Apasă pe iconița „?” lângă orice indicator pentru explicație, interpretare și context sectorial.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {INDICATOR_GUIDES.map((guide) => {
                const rawVal = company.fundamentals[guide.key];
                const formatted = formatIndicatorValue(guide.key, rawVal, company.currency);
                const isMissing = formatted === UNAVAILABLE_LABEL;
                return (
                  <div
                    key={guide.key}
                    className="flex flex-col justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {guide.label}
                      </span>
                      <ExplanationTrigger
                        termId={guide.key}
                        label={guide.label}
                        valueText={formatted}
                        onExplain={onExplain}
                        size="md"
                      />
                    </div>
                    <div
                      className={`mt-2 font-mono text-lg font-semibold tabular-nums ${
                        isMissing
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatted}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Rezumat situații financiare (ultimii 4-5 ani) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4">
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Rezumat situații financiare (ultimii ani)
                </h2>
                <ExplanationTrigger
                  termId="financialsChart"
                  label="Situații financiare multianuale"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Valori exprimate în milioane {company.currency}. Câmpurile neaplicabile sectorului sunt marcate „{UNAVAILABLE_LABEL}”.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="overflow-x-auto lg:col-span-6">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2.5 pr-4">An fiscal</th>
                      <th className="px-4 py-2.5 text-right">Venituri</th>
                      <th className="px-4 py-2.5 text-right">Profit net</th>
                      <th className="py-2.5 pl-4 text-right">Free Cash Flow</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {company.financials.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          {UNAVAILABLE_LABEL}
                        </td>
                      </tr>
                    ) : (
                      company.financials.map((row) => (
                        <tr key={row.year}>
                          <td className="py-3 pr-4 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {row.year}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {row.revenue !== null ? formatNumber(row.revenue, 0) : UNAVAILABLE_LABEL}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {row.netIncome !== null ? formatNumber(row.netIncome, 0) : UNAVAILABLE_LABEL}
                          </td>
                          <td className="py-3 pl-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {row.freeCashFlow !== null ? formatNumber(row.freeCashFlow, 0) : UNAVAILABLE_LABEL}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="lg:col-span-6">
                <FinancialsChart rows={company.financials} currency={company.currency} />
              </div>
            </div>
          </section>

          {/* Istoric scurt dividende companie */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Profil rapid dividende — {company.ticker}
                  </h2>
                  <ExplanationTrigger
                    termId="dividendYield"
                    label="Randament dividend"
                    valueText={
                      company.dividend.paysDividend && company.dividend.yieldPercent !== null
                        ? formatPercent(company.dividend.yieldPercent, 2)
                        : '0,00%'
                    }
                    onExplain={onExplain}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {company.dividend.paysDividend
                    ? `Plată ${company.dividend.frequency?.toLowerCase()} · Următoarea dată ex-dividend: ${formatDateRo(company.dividend.nextExDate)}`
                    : 'Această companie nu plătește dividende în prezent.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenDividends}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Vezi scorul de siguranță și simulatorul DRIP →
              </button>
            </div>
          </section>

          {/* Știri recente pe companie cu rezumat AI, sentiment și link către sursă */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <Newspaper className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Știri recente, sentiment AI și surse — {company.ticker}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Clasificare automată a tonului (pozitiv / neutru / negativ), rezumat AI și trimitere directă la sursa articolului.
                  </p>
                </div>
              </div>

              {resolvedNews.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleSummarizeAllNews()}
                  disabled={digestLoading}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/80"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{digestLoading ? 'Se generează sinteza...' : 'Sinteză AI toate știrile'}</span>
                </button>
              ) : null}
            </div>

            {newsDigest ? (
              <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-blue-950 dark:text-blue-100">
                    Sinteză generală ({newsDigest.poweredBy === 'gemini' ? 'Gemini AI' : 'Analiză locală'}) · Ton:{' '}
                    <span
                      className={
                        newsDigest.overallSentiment === 'pozitiv'
                          ? 'text-green-700 dark:text-green-400'
                          : newsDigest.overallSentiment === 'negativ'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }
                    >
                      {newsDigest.overallSentiment.toUpperCase()}
                    </span>
                  </span>
                </div>
                <p className="leading-relaxed text-slate-700 dark:text-slate-200">{newsDigest.digest}</p>
              </div>
            ) : null}

            {resolvedNews.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nu sunt disponibile știri recente pentru această companie.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {resolvedNews.map((item) => {
                  const aiResult = newsSummaries[item.id];
                  const safeUrl = sanitizeExternalHttpUrl(item.url);
                  const effectiveSentiment = aiResult?.sentiment ?? item.sentiment;
                  const sentimentLabel =
                    effectiveSentiment === 'pozitiv'
                      ? 'Pozitiv'
                      : effectiveSentiment === 'negativ'
                        ? 'Negativ'
                        : 'Neutru';
                  const sentimentClass =
                    effectiveSentiment === 'pozitiv'
                      ? 'text-green-700 dark:text-green-400'
                      : effectiveSentiment === 'negativ'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-600 dark:text-slate-400';

                  return (
                    <article key={item.id} className="space-y-2 py-4 first:pt-1 last:pb-1">
                      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className={`font-semibold ${sentimentClass}`}>
                              {sentimentLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {item.publisher}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatDateRo(item.publishedAt)}
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-baseline gap-1.5 hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                              >
                                <span>{item.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 self-center text-slate-400" aria-hidden="true" />
                              </a>
                            ) : (
                              item.title
                            )}
                          </h3>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSummarizeNewsItem(item)}
                            disabled={loadingNewsId === item.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Sparkles className="h-3 w-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                            <span>
                              {loadingNewsId === item.id
                                ? 'Rezum...'
                                : aiResult
                                  ? 'Reanalizează'
                                  : 'Rezumă cu AI'}
                            </span>
                          </button>
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/40"
                            >
                              <span>Sursă</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : null}
                        </div>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.summary}
                      </p>

                      {aiResult ? (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            Rezumat AI ({aiResult.poweredBy === 'gemini' ? 'Gemini' : 'Local'}):{' '}
                            <span className="font-normal text-slate-700 dark:text-slate-300">
                              {aiResult.aiSummary}
                            </span>
                          </p>
                          <p className="mt-1 text-slate-600 dark:text-slate-400">
                            <strong className="text-slate-800 dark:text-slate-200">Ce să urmărești:</strong>{' '}
                            {aiResult.aiKeyTakeaway}
                          </p>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
