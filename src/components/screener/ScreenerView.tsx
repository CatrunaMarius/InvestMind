/**
 * Modul Screener acțiuni:
 * Filtrare multi-criteriu pe indicatori fundamentali (P/E, randament dividend,
 * creștere venituri YoY, datorie/capital, sector, țară) și integrare directă cu Watchlist.
 */
import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bell,
  Bookmark,
  BookmarkCheck,
  RotateCcw,
  Search,
} from 'lucide-react';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../../data/seekingAlphaData';
import type { AssetType, CompanyProfile, ScreenerFilters } from '../../types/finance';
import {
  formatBillions,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import {
  DEFAULT_SCREENER_FILTERS,
  DIVIDEND_SCREENER_PRESET,
  runScreener,
  type ScreenerSortKey,
} from '../../utils/screenerCalc';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface ScreenerViewProps {
  companies: CompanyProfile[];
  watchlistTickers: Set<string>;
  onToggleWatchlist: (company: CompanyProfile) => void;
  onInspectCompany: (ticker: string) => void;
  onOpenWatchlist?: () => void;
  onOpenAlerts?: () => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

export function ScreenerView({
  companies,
  watchlistTickers,
  onToggleWatchlist,
  onInspectCompany,
  onOpenWatchlist,
  onOpenAlerts,
  onExplain,
}: ScreenerViewProps) {
  const [filters, setFilters] = useState<ScreenerFilters>(DEFAULT_SCREENER_FILTERS);
  const [sortKey, setSortKey] = useState<ScreenerSortKey>('marketCapBillions');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const sectors = useMemo(
    () => Array.from(new Set(companies.map((c) => c.sector))).sort((a, b) => a.localeCompare(b, 'ro')),
    [companies],
  );
  const countries = useMemo(
    () => Array.from(new Set(companies.map((c) => c.country))).sort((a, b) => a.localeCompare(b, 'ro')),
    [companies],
  );

  const rows = useMemo(
    () =>
      runScreener(companies, filters, {
        watchlistTickers,
        supplementsByTicker: SEEKING_ALPHA_SUPPLEMENTS,
        sortKey,
        sortDir,
      }),
    [companies, filters, watchlistTickers, sortKey, sortDir],
  );

  const handleSort = (key: ScreenerSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'ticker' || key === 'pe' || key === 'debtToEquity' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Screener companii &amp; dividende
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Filtrează acțiuni și ETF-uri după evaluare (P/E), randament, ani de creștere a dividendului, payout ratio și sector.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {onOpenWatchlist ? (
            <button
              type="button"
              onClick={onOpenWatchlist}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Bookmark className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Watchlist ({watchlistTickers.size})</span>
            </button>
          ) : null}
          {onOpenAlerts ? (
            <button
              type="button"
              onClick={onOpenAlerts}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Bell className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>Alerte</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setFilters(DEFAULT_SCREENER_FILTERS)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Resetează filtrele</span>
          </button>
        </div>
      </div>

      {/* Preset-uri rapide */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Filtre rapide:</span>
        <button
          type="button"
          onClick={() => setFilters(DIVIDEND_SCREENER_PRESET)}
          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:border-blue-400 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200"
        >
          Screener Dividende (≥2% · ≥5 ani · Payout ≤80%)
        </button>
        <button
          type="button"
          onClick={() =>
            setFilters({
              ...DEFAULT_SCREENER_FILTERS,
              peMax: '20',
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
        >
          Evaluare atractivă (P/E ≤ 20)
        </button>
        <button
          type="button"
          onClick={() =>
            setFilters({
              ...DEFAULT_SCREENER_FILTERS,
              dividendYieldMin: '3',
              onlyDividendPayers: true,
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
        >
          Dividende ≥ 3%
        </button>
        <button
          type="button"
          onClick={() =>
            setFilters({
              ...DEFAULT_SCREENER_FILTERS,
              revenueGrowthMin: '8',
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
        >
          Creștere venituri ≥ 8%
        </button>
        <button
          type="button"
          onClick={() =>
            setFilters({
              ...DEFAULT_SCREENER_FILTERS,
              debtToEquityMax: '0.7',
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
        >
          Îndatorare redusă (D/E ≤ 0,7)
        </button>
      </div>

      {/* Panou filtre */}
      <section
        aria-label="Filtre screener"
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="scr-search" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Căutare simbol / nume
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="scr-search"
                type="search"
                value={filters.search}
                onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
                placeholder="ex. AAPL, Banca..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="scr-sector" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Sector
            </label>
            <select
              id="scr-sector"
              value={filters.sector}
              onChange={(e) => setFilters((p) => ({ ...p, sector: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Toate sectoarele</option>
              {sectors.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="scr-country" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Țară
            </label>
            <select
              id="scr-country"
              value={filters.country}
              onChange={(e) => setFilters((p) => ({ ...p, country: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Toate țările</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="scr-pe-min" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                P/E minim
              </label>
              <input
                id="scr-pe-min"
                type="number"
                step="0.5"
                value={filters.peMin}
                onChange={(e) => setFilters((p) => ({ ...p, peMin: e.target.value }))}
                placeholder="ex. 5"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="scr-pe-max" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                P/E maxim
              </label>
              <input
                id="scr-pe-max"
                type="number"
                step="0.5"
                value={filters.peMax}
                onChange={(e) => setFilters((p) => ({ ...p, peMax: e.target.value }))}
                placeholder="ex. 30"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="scr-yield-min" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Randament dividend minim (%)
            </label>
            <input
              id="scr-yield-min"
              type="number"
              step="0.1"
              min="0"
              value={filters.dividendYieldMin}
              onChange={(e) => setFilters((p) => ({ ...p, dividendYieldMin: e.target.value }))}
              placeholder="ex. 2.5"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="scr-growth-min" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Creștere venituri YoY min (%)
            </label>
            <input
              id="scr-growth-min"
              type="number"
              step="1"
              value={filters.revenueGrowthMin}
              onChange={(e) => setFilters((p) => ({ ...p, revenueGrowthMin: e.target.value }))}
              placeholder="ex. 5"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="scr-debt-max" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Datorie / Capital propriu max (x)
            </label>
            <input
              id="scr-debt-max"
              type="number"
              step="0.1"
              min="0"
              value={filters.debtToEquityMax}
              onChange={(e) => setFilters((p) => ({ ...p, debtToEquityMax: e.target.value }))}
              placeholder="ex. 1.0"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="scr-asset-type" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Tip activ
            </label>
            <select
              id="scr-asset-type"
              value={filters.assetType ?? 'ALL'}
              onChange={(e) =>
                setFilters((p) => ({ ...p, assetType: e.target.value as 'ALL' | AssetType }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Acțiuni &amp; ETF-uri</option>
              <option value="Acțiune">Doar acțiuni individuale</option>
              <option value="ETF">Doar ETF-uri</option>
            </select>
          </div>

          <div>
            <label htmlFor="scr-growth-years-min" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Ani creștere dividend min
            </label>
            <input
              id="scr-growth-years-min"
              type="number"
              min="0"
              step="1"
              value={filters.minGrowthYears ?? ''}
              onChange={(e) => setFilters((p) => ({ ...p, minGrowthYears: e.target.value }))}
              placeholder="ex. 5"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="scr-payout-max" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Payout Ratio maxim (%)
            </label>
            <input
              id="scr-payout-max"
              type="number"
              min="0"
              step="5"
              value={filters.maxPayoutRatio ?? ''}
              onChange={(e) => setFilters((p) => ({ ...p, maxPayoutRatio: e.target.value }))}
              placeholder="ex. 80"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="scr-div-change" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Modificare recentă dividend
            </label>
            <select
              id="scr-div-change"
              value={filters.dividendChangeStatus ?? 'ALL'}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  dividendChangeStatus: e.target.value as 'ALL' | 'crescut' | 'taiat_suspendat',
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Toate modificările</option>
              <option value="crescut">Dividend crescut recent</option>
              <option value="taiat_suspendat">Tăiat sau suspendat</option>
            </select>
          </div>

          <div className="flex flex-col justify-end gap-1.5 pb-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={filters.onlyDividendPayers}
                onChange={(e) => setFilters((p) => ({ ...p, onlyDividendPayers: e.target.checked }))}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Doar plătitori de dividende</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={filters.onlyWatchlist}
                onChange={(e) => setFilters((p) => ({ ...p, onlyWatchlist: e.target.checked }))}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Doar din Watchlist</span>
            </label>
          </div>
        </div>
      </section>

      {/* Tabel rezultate */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Rezultate ({rows.length} din {companies.length} companii)
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Apasă pe antetul coloanei pentru sortare.
          </span>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Nicio companie nu corespunde criteriilor selectate.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Relaxează unul dintre praguri (P/E, randament, creștere sau datorie).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3">
                    <button type="button" onClick={() => handleSort('ticker')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                      <span>Companie</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button type="button" onClick={() => handleSort('currentPrice')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                      <span>Preț</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button type="button" onClick={() => handleSort('marketCapBillions')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                        <span>Capitalizare</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                      <ExplanationTrigger termId="marketCap" label="Capitalizare" onExplain={onExplain} />
                    </div>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button type="button" onClick={() => handleSort('pe')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                        <span>P/E</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                      <ExplanationTrigger termId="pe" label="P/E" onExplain={onExplain} />
                    </div>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button type="button" onClick={() => handleSort('dividendYield')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                        <span>Randament</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                      <ExplanationTrigger termId="dividendYield" label="Randament dividend" onExplain={onExplain} />
                    </div>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button type="button" onClick={() => handleSort('revenueGrowthPercent')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                        <span>Creștere ven.</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                      <ExplanationTrigger termId="revenueGrowth" label="Creștere venituri" onExplain={onExplain} />
                    </div>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button type="button" onClick={() => handleSort('debtToEquity')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                        <span>D/E</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                      <ExplanationTrigger termId="debtToEquity" label="Datorie / Capital propriu" onExplain={onExplain} />
                    </div>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button type="button" onClick={() => handleSort('roe')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100">
                        <span>ROE</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                      <ExplanationTrigger termId="roe" label="ROE" onExplain={onExplain} />
                    </div>
                  </th>
                  <th className="px-5 py-3 text-right">Watchlist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rows.map(({ company, revenueGrowthPercent, dailyChangePercent, inWatchlist }) => (
                  <tr key={company.ticker} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onInspectCompany(company.ticker)}
                        className="group text-left"
                      >
                        <div className="font-mono font-semibold text-blue-600 group-hover:underline dark:text-blue-400">
                          {company.ticker}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {company.name} · {company.sector} · {company.country} · {company.assetType ?? 'Acțiune'}
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {formatMoney(company.currentPrice, company.currency)}
                      </div>
                      {dailyChangePercent !== null ? (
                        <div
                          className={`text-[11px] ${
                            dailyChangePercent >= 0
                              ? 'text-green-600 dark:text-green-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatPercent(dailyChangePercent, 2, true)}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {formatBillions(company.marketCapBillions, company.currency)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {company.fundamentals.pe !== null
                        ? `${formatNumber(company.fundamentals.pe, 1)}x`
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      <div>
                        {company.dividend.paysDividend && company.dividend.yieldPercent !== null
                          ? formatPercent(company.dividend.yieldPercent, 2)
                          : '0,00%'}
                      </div>
                      {company.dividend.paysDividend &&
                      (company.dividend.consecutiveGrowthYears !== null ||
                        company.dividend.payoutRatio !== null) ? (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {company.dividend.consecutiveGrowthYears ?? 0}a · P:{' '}
                          {company.dividend.payoutRatio !== null
                            ? formatPercent(company.dividend.payoutRatio, 0)
                            : UNAVAILABLE_LABEL}
                        </div>
                      ) : null}
                    </td>
                    <td
                      className={`px-3 py-3.5 text-right font-mono tabular-nums ${
                        revenueGrowthPercent === null
                          ? 'text-slate-400'
                          : revenueGrowthPercent >= 0
                            ? 'text-green-600 dark:text-green-400'
                            : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {revenueGrowthPercent !== null
                        ? formatPercent(revenueGrowthPercent, 1, true)
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {company.fundamentals.debtToEquity !== null
                        ? `${formatNumber(company.fundamentals.debtToEquity, 2)}x`
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {company.fundamentals.roe !== null
                        ? formatPercent(company.fundamentals.roe, 1)
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(company)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          inWatchlist
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {inWatchlist ? (
                          <>
                            <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Urmărit</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Adaugă</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
