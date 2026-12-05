/**
 * Hartă termică a randamentului de dividend (Yield Heatmap) pentru deținerile curente din portofoliu.
 * Evidențiază vizual activele cu cel mai mare randament curent și contribuția lor la venitul anual estimat.
 */
import { useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import type {
  CompanyProfile,
  CurrencyCode,
  DividendTaxConfig,
  DividendYieldHeatmapTier,
  PortfolioPosition,
} from '../../types/finance';
import { buildDividendYieldHeatmap } from '../../utils/dividendCalc';
import { formatMoney, formatPercent } from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface DividendYieldHeatmapSectionProps {
  positions: PortfolioPosition[];
  companiesByTicker: Record<string, CompanyProfile>;
  displayCurrency: CurrencyCode;
  taxConfig: DividendTaxConfig;
  commissionPercent?: number;
  onSelectTicker: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

type HeatmapSortMode = 'yield' | 'income' | 'weight';

const TIER_STYLES: Record<
  DividendYieldHeatmapTier,
  {
    cardClass: string;
    badgeClass: string;
    yieldTextClass: string;
    barClass: string;
    shortLabel: string;
  }
> = {
  very_high: {
    cardClass:
      'border-emerald-400 bg-emerald-100/80 hover:border-emerald-600 dark:border-emerald-600/80 dark:bg-emerald-950/65 dark:hover:border-emerald-400',
    badgeClass:
      'border-emerald-400 bg-emerald-200/80 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-900/80 dark:text-emerald-200',
    yieldTextClass: 'text-emerald-800 dark:text-emerald-300',
    barClass: 'bg-emerald-600 dark:bg-emerald-400',
    shortLabel: '≥ 5,5%',
  },
  high: {
    cardClass:
      'border-emerald-300 bg-emerald-50 hover:border-emerald-500 dark:border-emerald-700/70 dark:bg-emerald-950/35 dark:hover:border-emerald-500',
    badgeClass:
      'border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
    yieldTextClass: 'text-emerald-700 dark:text-emerald-400',
    barClass: 'bg-emerald-500 dark:bg-emerald-500',
    shortLabel: '3,5–5,5%',
  },
  moderate: {
    cardClass:
      'border-sky-300 bg-sky-50/90 hover:border-sky-500 dark:border-sky-700/70 dark:bg-sky-950/35 dark:hover:border-sky-500',
    badgeClass:
      'border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
    yieldTextClass: 'text-sky-700 dark:text-sky-400',
    barClass: 'bg-sky-500 dark:bg-sky-400',
    shortLabel: '1,5–3,5%',
  },
  low: {
    cardClass:
      'border-slate-300 bg-slate-100/80 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/55 dark:hover:border-slate-500',
    badgeClass:
      'border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
    yieldTextClass: 'text-slate-800 dark:text-slate-200',
    barClass: 'bg-slate-500 dark:bg-slate-400',
    shortLabel: '< 1,5%',
  },
  none: {
    cardClass:
      'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700',
    badgeClass:
      'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400',
    yieldTextClass: 'text-slate-500 dark:text-slate-400',
    barClass: 'bg-slate-300 dark:bg-slate-700',
    shortLabel: '0%',
  },
};

export function DividendYieldHeatmapSection({
  positions,
  companiesByTicker,
  displayCurrency,
  taxConfig,
  commissionPercent = 0,
  onSelectTicker,
  onExplain,
}: DividendYieldHeatmapSectionProps) {
  const [sortBy, setSortBy] = useState<HeatmapSortMode>('yield');

  const summary = useMemo(
    () =>
      buildDividendYieldHeatmap(
        positions,
        companiesByTicker,
        taxConfig,
        commissionPercent,
      ),
    [positions, companiesByTicker, taxConfig, commissionPercent],
  );

  const sortedItems = useMemo(() => {
    const copy = [...summary.items];
    if (sortBy === 'income') {
      return copy.sort(
        (a, b) =>
          b.annualNetDisplay - a.annualNetDisplay ||
          (b.currentYieldPercent ?? -1) - (a.currentYieldPercent ?? -1),
      );
    }
    if (sortBy === 'weight') {
      return copy.sort(
        (a, b) =>
          b.weightPercent - a.weightPercent ||
          (b.currentYieldPercent ?? -1) - (a.currentYieldPercent ?? -1),
      );
    }
    return copy;
  }, [summary.items, sortBy]);

  return (
    <section
      aria-label="Hartă termică a randamentului din dividende"
      data-testid="dividend-yield-heatmap"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Antet */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start dark:border-slate-800">
        <div>
          <div className="flex items-center gap-1.5">
            <Flame
              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hartă termică a randamentului din dividende
            </h2>
            <ExplanationTrigger
              termId="dividendYield"
              label="Hartă termică randament dividend"
              valueText={formatPercent(summary.weightedAvgYieldPercent)}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Intensitatea culorii reflectă randamentul curent al fiecărui activ din portofoliu, pentru a identifica rapid sursele principale de venit relativ. Apasă pe o celulă pentru a inspecta compania.
          </p>
        </div>

        <div
          role="group"
          aria-label="Sortare hartă termică randament"
          className="inline-flex shrink-0 flex-wrap items-center gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setSortBy('yield')}
            aria-pressed={sortBy === 'yield'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              sortBy === 'yield'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Randament %
          </button>
          <button
            type="button"
            onClick={() => setSortBy('income')}
            aria-pressed={sortBy === 'income'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              sortBy === 'income'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Venit net
          </button>
          <button
            type="button"
            onClick={() => setSortBy('weight')}
            aria-pressed={sortBy === 'weight'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              sortBy === 'weight'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Pondere %
          </button>
        </div>
      </div>

      {/* Sumar KPI */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Randament brut ponderat pe portofoliu
          </span>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatPercent(summary.weightedAvgYieldPercent)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {summary.payingCount} active plătitoare · {summary.nonPayingCount} fără dividend
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Cel mai mare randament curent
          </span>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.topYieldAsset && summary.topYieldAsset.currentYieldPercent !== null
              ? `${summary.topYieldAsset.ticker} · ${formatPercent(summary.topYieldAsset.currentYieldPercent)}`
              : '—'}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {summary.topYieldAsset ? summary.topYieldAsset.companyName : 'Niciun activ cu dividend'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Principalul generator de venit net/an
          </span>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {summary.topIncomeAsset
              ? `${summary.topIncomeAsset.ticker} · ${formatMoney(summary.topIncomeAsset.annualNetDisplay, displayCurrency)}`
              : formatMoney(0, displayCurrency)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {summary.topIncomeAsset
              ? `${formatPercent(summary.topIncomeAsset.incomeSharePercent, 1)} din totalul dividendelor nete`
              : 'Venit anual estimat indisponibil'}
          </div>
        </div>
      </div>

      {/* Legendă intensitate */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Scară intensitate randament:
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-emerald-400 bg-emerald-200 dark:border-emerald-600 dark:bg-emerald-900" />
            Foarte ridicat (≥ 5,5%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-emerald-300 bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60" />
            Ridicat (3,5%–5,5%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-sky-300 bg-sky-100 dark:border-sky-700 dark:bg-sky-950/60" />
            Moderat (1,5%–3,5%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-800" />
            Scăzut (&lt; 1,5%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900" />
            Fără dividend (0%)
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
          Total net/an: {formatMoney(summary.totalAnnualNetDisplay, displayCurrency)}
        </span>
      </div>

      {/* Grilă Heatmap */}
      {sortedItems.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Nu există dețineri în portofoliul activ pentru a afișa harta termică.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adaugă tranzacții în portofoliu pentru a vedea randamentul curent și ponderea fiecărui activ în venitul din dividende.
          </p>
        </div>
      ) : (
        <div
          data-testid="dividend-yield-heatmap-grid"
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {sortedItems.map((item) => {
            const style = TIER_STYLES[item.tier];
            const barWidth = Math.min(100, Math.max(item.incomeSharePercent > 0 ? 4 : 0, item.incomeSharePercent));

            return (
              <button
                key={item.ticker}
                type="button"
                onClick={() => onSelectTicker(item.ticker)}
                aria-label={`${item.ticker} (${item.companyName}), randament ${
                  item.currentYieldPercent !== null
                    ? formatPercent(item.currentYieldPercent)
                    : 'fără dividend'
                }, venit net anual ${formatMoney(item.annualNetDisplay, displayCurrency)}`}
                className={`group flex min-h-[144px] flex-col justify-between rounded-lg border p-3.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 ${style.cardClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-300">
                        {item.ticker}
                      </span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${style.badgeClass}`}
                      >
                        {style.shortLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                      {item.companyName}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                    <div>Pondere</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {formatPercent(item.weightPercent, 1)}
                    </div>
                  </div>
                </div>

                <div className="my-2.5 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Randament curent
                    </div>
                    <div
                      className={`font-mono text-2xl font-bold tabular-nums ${style.yieldTextClass}`}
                    >
                      {item.currentYieldPercent !== null
                        ? formatPercent(item.currentYieldPercent)
                        : '0,00%'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">YoC</div>
                    <div className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                      {item.yieldOnCostPercent !== null
                        ? formatPercent(item.yieldOnCostPercent)
                        : '—'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-600 dark:text-slate-400">
                      Venit net/an
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(item.annualNetDisplay, displayCurrency)}
                    </span>
                  </div>
                  <div
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-xs bg-white/70 dark:bg-slate-900/70"
                    title={`Cotă din venitul anual al portofoliului: ${formatPercent(item.incomeSharePercent, 1)}`}
                  >
                    <div
                      className={`h-full rounded-xs transition-all ${style.barClass}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{item.sector}</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {formatPercent(item.incomeSharePercent, 1)} din venit
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
