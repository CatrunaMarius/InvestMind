/**
 * Secțiuni Tracker Dividende Pro (stil dividend.watch):
 * 1. KPI Strip: Yield on Cost (YoC), Randament curent, Creștere YoY, Comision broker (%) editabil
 * 2. Grafic venit dividende Realizat vs. Prognozat (24 luni sau 5 ani) după taxe și comisioane
 * 3. Diversificare 4D (Sector, Țară, Monedă, Tip de activ) + Avertismente automate de concentrare
 * 4. Calendar automat unificat al datelor importante (Ex-dividend, Plată, Raportări, Scindări)
 * 5. Evidențiere automată a schimbărilor de dividend (crescut / tăiat / suspendat)
 * 6. Simulator interactiv „Ce-ar fi dacă adaug X?”
 */
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FlaskConical,
  PieChart,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { SEEKING_ALPHA_SUPPLEMENTS } from '../../data/seekingAlphaData';
import type {
  CompanyProfile,
  ConcentrationThresholds,
  CurrencyCode,
  DividendTaxConfig,
  PortfolioSummary,
  Transaction,
  UnifiedCalendarEventType,
} from '../../types/finance';
import {
  buildRealizedAndForecastedDividends,
  buildUnifiedKeyDatesCalendar,
  computePortfolioYoyDividendGrowth,
  detectPortfolioDividendChanges,
} from '../../utils/dividendCalc';
import {
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { evaluateConcentrationBreaches } from '../../utils/portfolioAnalytics';
import { simulateWhatIfAddPosition } from '../../utils/portfolioCalc';
import { AllocationBarList } from '../common/Charts';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';

interface DividendTrackerProSectionsProps {
  portfolio: PortfolioSummary;
  transactions: Transaction[];
  companies: CompanyProfile[];
  companiesByTicker: Record<string, CompanyProfile>;
  taxConfig: DividendTaxConfig;
  dividendCommissionPercent: number;
  onChangeDividendCommissionPercent?: (pct: number) => void;
  watchlistTickers?: Set<string>;
  thresholds?: ConcentrationThresholds;
  goalMonthlyNetTarget: number;
  goalCurrency: CurrencyCode;
  goalProgressPercent: number;
  currentMonthlyNetInGoalCurrency: number;
  onSelectTicker: (ticker: string) => void;
  onQuickAddTransaction?: (tx: Transaction) => void;
  onExplain?: (termId: string, valueText?: string) => void;
}

type CalendarFilter = 'all' | UnifiedCalendarEventType;

export function DividendTrackerProSections({
  portfolio,
  transactions,
  companies,
  companiesByTicker,
  taxConfig,
  dividendCommissionPercent,
  onChangeDividendCommissionPercent,
  watchlistTickers = new Set(),
  thresholds = { maxCompanyPercent: 25, maxSectorPercent: 35, maxCountryPercent: 60 },
  goalMonthlyNetTarget,
  goalCurrency,
  goalProgressPercent,
  currentMonthlyNetInGoalCurrency,
  onSelectTicker,
  onQuickAddTransaction,
  onExplain,
}: DividendTrackerProSectionsProps) {
  const [chartHorizon, setChartHorizon] = useState<'monthly' | 'annual'>('monthly');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [calendarFilter, setCalendarFilter] = useState<CalendarFilter>('all');

  // Simulator „Ce-ar fi dacă adaug X?”
  const [whatIfTicker, setWhatIfTicker] = useState<string>(() => companies[0]?.ticker ?? 'AAPL');
  const [whatIfShares, setWhatIfShares] = useState<string>('10');
  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  const realizedVsForecast = useMemo(
    () =>
      buildRealizedAndForecastedDividends(
        transactions,
        companiesByTicker,
        portfolio.displayCurrency,
        taxConfig,
        dividendCommissionPercent,
      ),
    [transactions, companiesByTicker, portfolio.displayCurrency, taxConfig, dividendCommissionPercent],
  );

  const yoyGrowth = useMemo(
    () =>
      computePortfolioYoyDividendGrowth(
        portfolio.positions,
        companiesByTicker,
        SEEKING_ALPHA_SUPPLEMENTS,
      ),
    [portfolio.positions, companiesByTicker],
  );

  const unifiedCalendar = useMemo(
    () =>
      buildUnifiedKeyDatesCalendar(
        portfolio.positions,
        companiesByTicker,
        SEEKING_ALPHA_SUPPLEMENTS,
        portfolio.displayCurrency,
        taxConfig,
        dividendCommissionPercent,
        watchlistTickers,
      ),
    [
      portfolio.positions,
      companiesByTicker,
      portfolio.displayCurrency,
      taxConfig,
      dividendCommissionPercent,
      watchlistTickers,
    ],
  );

  const filteredCalendar = useMemo(() => {
    if (calendarFilter === 'all') return unifiedCalendar;
    return unifiedCalendar.filter((ev) => ev.type === calendarFilter);
  }, [unifiedCalendar, calendarFilter]);

  const dividendChanges = useMemo(
    () =>
      detectPortfolioDividendChanges(
        companies,
        portfolio.positions,
        SEEKING_ALPHA_SUPPLEMENTS,
      ),
    [companies, portfolio.positions],
  );

  const concentrationBreaches = useMemo(
    () => evaluateConcentrationBreaches(portfolio, thresholds),
    [portfolio, thresholds],
  );

  const whatIfResult = useMemo(
    () =>
      simulateWhatIfAddPosition({
        transactions,
        companiesByTicker,
        displayCurrency: portfolio.displayCurrency,
        ticker: whatIfTicker,
        addedShares: Number(whatIfShares) || 0,
        taxConfig,
        commissionPercent: dividendCommissionPercent,
        monthlyIncomeGoalNet: goalMonthlyNetTarget,
        goalCurrency,
        thresholds,
      }),
    [
      transactions,
      companiesByTicker,
      portfolio.displayCurrency,
      whatIfTicker,
      whatIfShares,
      taxConfig,
      dividendCommissionPercent,
      goalMonthlyNetTarget,
      goalCurrency,
      thresholds,
    ],
  );

  const activeChartSeries =
    chartHorizon === 'monthly' ? realizedVsForecast.monthly : realizedVsForecast.annual;
  const maxBarValue = useMemo(() => {
    const vals = activeChartSeries.map((pt) => pt.grossAmountDisplay);
    return Math.max(...vals, 1);
  }, [activeChartSeries]);

  const hoveredMonthlyPoint =
    chartHorizon === 'monthly' && hoveredMonthIdx !== null
      ? realizedVsForecast.monthly[hoveredMonthIdx] ?? null
      : null;

  const handleQuickAddWhatIf = () => {
    if (!onQuickAddTransaction || !whatIfResult || whatIfResult.addedShares <= 0) return;
    const comp = companiesByTicker[whatIfResult.ticker];
    if (!comp) return;
    onQuickAddTransaction({
      id: `tx-whatif-${Date.now()}`,
      ticker: comp.ticker,
      type: 'BUY',
      quantity: whatIfResult.addedShares,
      price: comp.currentPrice,
      date: new Date().toISOString().slice(0, 10),
      commission: 0,
      currency: comp.currency,
      notes: 'Adăugată din simulatorul Ce-ar fi dacă',
    });
    setAddedNotice(
      `Adăugat în portofoliu: ${formatNumber(whatIfResult.addedShares, 2)} × ${comp.ticker} la ${formatMoney(comp.currentPrice, comp.currency)}.`,
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Bandă KPI Tracker Dividende Pro: YoC, Randament curent, Creștere YoY, Progres obiectiv & Comision */}
      <section aria-label="Sumar tracker dividende" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Yield on Cost (YoC) portofoliu
            </span>
            <ExplanationTrigger
              termId="yieldOnCost"
              label="Yield on Cost (YoC)"
              valueText={formatPercent(portfolio.portfolioYieldOnCost ?? 0, 2)}
              onExplain={onExplain}
            />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {formatPercent(portfolio.portfolioYieldOnCost ?? 0, 2)}
          </div>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Randament curent pe valoare: {formatPercent(portfolio.portfolioDividendYield, 2)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Creștere dividend față de anul trecut
            </span>
            <ExplanationTrigger
              termId="dividendChanges"
              label="Creștere și modificări ale dividendelor"
              valueText={yoyGrowth !== null ? formatPercent(yoyGrowth, 2, true) : UNAVAILABLE_LABEL}
              onExplain={onExplain}
            />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              yoyGrowth === null
                ? 'text-slate-400'
                : yoyGrowth >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
            }`}
          >
            {yoyGrowth !== null ? formatPercent(yoyGrowth, 2, true) : UNAVAILABLE_LABEL}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Medie ponderată cu venitul fiecărei poziții
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Realizat 12L vs. Prognozat 12L (Net)
            </span>
            <ExplanationTrigger
              termId="realizedVsForecastDividends"
              label="Dividende realizate vs prognozate"
              valueText={formatMoney(realizedVsForecast.totalForecast12MNet, portfolio.displayCurrency)}
              onExplain={onExplain}
            />
          </div>
          <div className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatMoney(realizedVsForecast.totalRealized12MNet, portfolio.displayCurrency)} /{' '}
            <span className="text-emerald-600 dark:text-emerald-400">
              {formatMoney(realizedVsForecast.totalForecast12MNet, portfolio.displayCurrency)}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            După taxe pe țară și comision {formatPercent(dividendCommissionPercent, 1)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Obiectiv lunar &amp; Comision broker
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatPercent(goalProgressPercent, 1)}
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${Math.min(100, Math.max(0, goalProgressPercent))}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              {formatMoney(currentMonthlyNetInGoalCurrency, goalCurrency)} / {formatMoney(goalMonthlyNetTarget, goalCurrency, 0)}
            </span>
            {onChangeDividendCommissionPercent ? (
              <label className="inline-flex items-center gap-1">
                <span>Comis.%:</span>
                <input
                  type="number"
                  min="0"
                  max="15"
                  step="0.1"
                  aria-label="Comision broker pe dividende (%)"
                  value={dividendCommissionPercent}
                  onChange={(e) =>
                    onChangeDividendCommissionPercent(Math.max(0, Math.min(15, Number(e.target.value) || 0)))
                  }
                  className="w-14 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-right font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
            ) : null}
          </div>
        </div>
      </section>

      {/* 2. Grafic venit din dividende: Realizat + Prognozat (după taxe și comisioane) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Venit din dividende: Realizat vs. Prognozat (Net după taxe și comisioane)
              </h2>
              <ExplanationTrigger
                termId="realizedVsForecastDividends"
                label="Grafic realizat și prognozat dividende"
                onExplain={onExplain}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stânga (albastru): încasări istorice calculate pe deținerile de la fiecare dată ex-dividend · Dreapta (verde): proiecție pe deținerile curente.
            </p>
          </div>

          <div className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setChartHorizon('monthly')}
              className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                chartHorizon === 'monthly'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Lunar (24 luni)
            </button>
            <button
              type="button"
              onClick={() => setChartHorizon('annual')}
              className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                chartHorizon === 'annual'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Anual (5 ani)
            </button>
          </div>
        </div>

        {hoveredMonthlyPoint ? (
          <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-mono tabular-nums dark:border-slate-800 dark:bg-slate-800/40">
            <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">
              {hoveredMonthlyPoint.label} ({hoveredMonthlyPoint.kind === 'realizat' ? 'Realizat' : 'Prognozat'})
            </span>
            <span>Brut: {formatMoney(hoveredMonthlyPoint.grossAmountDisplay, portfolio.displayCurrency)}</span>
            <span className="text-red-600 dark:text-red-400">
              Taxe + comision: -{formatMoney(hoveredMonthlyPoint.taxAmountDisplay + hoveredMonthlyPoint.commissionAmountDisplay, portfolio.displayCurrency)}
            </span>
            <span className="font-bold text-emerald-700 dark:text-emerald-400">
              Net: {formatMoney(hoveredMonthlyPoint.netAmountDisplay, portfolio.displayCurrency)}
            </span>
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <svg
            viewBox="0 0 840 230"
            className="min-w-[640px] w-full"
            role="img"
            aria-label="Grafic dividende realizate și prognozate"
            onMouseLeave={() => setHoveredMonthIdx(null)}
          >
            {/* Linii orizontale de referință */}
            {[0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = 185 - ratio * 155;
              return (
                <line
                  key={ratio}
                  x1={32}
                  x2={826}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
              );
            })}

            {activeChartSeries.map((pt, idx) => {
              const count = activeChartSeries.length;
              const slotW = 790 / count;
              const barW = Math.min(44, Math.max(12, slotW * 0.64));
              const x = 34 + idx * slotW + (slotW - barW) / 2;
              const grossH = Math.max(2, (pt.grossAmountDisplay / maxBarValue) * 155);
              const netH = Math.max(2, (pt.netAmountDisplay / maxBarValue) * 155);
              const yGross = 185 - grossH;
              const yNet = 185 - netH;
              const isRealized = pt.kind === 'realizat';

              return (
                <g
                  key={chartHorizon === 'monthly' ? (pt as { monthKey: string }).monthKey : String((pt as { year: number }).year)}
                  onMouseEnter={() => {
                    if (chartHorizon === 'monthly') setHoveredMonthIdx(idx);
                  }}
                >
                  {/* Bară Brut fundal discret */}
                  <rect
                    x={x}
                    y={yGross}
                    width={barW}
                    height={grossH}
                    rx={3}
                    fill={isRealized ? '#93c5fd' : '#86efac'}
                    opacity={0.4}
                  />
                  {/* Bară Net principală */}
                  <rect
                    x={x}
                    y={yNet}
                    width={barW}
                    height={netH}
                    rx={3}
                    fill={isRealized ? '#2563eb' : '#10b981'}
                  />
                  {(chartHorizon === 'annual' || idx % 2 === 0 || idx === count - 1) ? (
                    <text
                      x={x + barW / 2}
                      y={208}
                      textAnchor="middle"
                      fontSize="10"
                      fill="currentColor"
                      className="font-mono text-slate-500 dark:text-slate-400"
                    >
                      {chartHorizon === 'monthly'
                        ? (pt as { label: string }).label
                        : String((pt as { year: number }).year)}
                    </text>
                  ) : null}
                  {chartHorizon === 'annual' ? (
                    <text
                      x={x + barW / 2}
                      y={Math.max(14, yNet - 6)}
                      textAnchor="middle"
                      fontSize="10"
                      fill="currentColor"
                      className="font-mono font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {formatMoney(pt.netAmountDisplay, portfolio.displayCurrency, 0)}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-5 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
            Venit net realizat
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
            Venit net prognozat
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
            Contur superior = Venit brut înainte de taxe și comisioane
          </span>
        </div>
      </section>

      {/* 3. Diversificare 4D + Avertismente de concentrare */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <PieChart className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Diversificare 4D (Sector, Țară, Monedă, Tip activ) &amp; Avertismente concentrare
                </h2>
                <ExplanationTrigger
                  termId="assetTypeDiversification"
                  label="Diversificare pe tip de activ și monedă"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Praguri monitorizate: max {thresholds.maxCompanyPercent}% / companie · {thresholds.maxSectorPercent}% / sector · {thresholds.maxCountryPercent}% / țară.
              </p>
            </div>
          </div>
        </div>

        {concentrationBreaches.length > 0 ? (
          <div
            role="status"
            className="mb-5 rounded-lg border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>Avertismente de concentrare ({concentrationBreaches.length})</span>
            </div>
            <ul className="list-disc space-y-1 pl-5">
              {concentrationBreaches.map((b, i) => (
                <li key={`${b.dimension}-${b.label}-${i}`}>
                  {b.dimension} <strong>{b.label}</strong>: {formatPercent(b.actualPercent, 1)} (depășește pragul de{' '}
                  {formatPercent(b.thresholdPercent, 0)} cu +{formatPercent(b.excessPercent, 1)})
                </li>
              ))}
            </ul>
          </div>
        ) : portfolio.positions.length > 0 ? (
          <div className="mb-5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Portofoliul respectă toate pragurile tale de diversificare configurate.</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Pe Sector
            </h3>
            <AllocationBarList slices={portfolio.bySector} currency={portfolio.displayCurrency} />
          </div>
          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Pe Țară
            </h3>
            <AllocationBarList slices={portfolio.byCountry} currency={portfolio.displayCurrency} />
          </div>
          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Pe Monedă
            </h3>
            <AllocationBarList slices={portfolio.byCurrency ?? []} currency={portfolio.displayCurrency} />
          </div>
          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Pe Tip de activ
            </h3>
            <AllocationBarList slices={portfolio.byAssetType ?? []} currency={portfolio.displayCurrency} />
          </div>
        </div>
      </section>

      {/* 4. Calendar automat al datelor importante + 5. Schimbări automate de dividend */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Calendar unificat */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex items-start gap-2.5">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Calendar automat al datelor importante
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ex-dividend, plăți estimate, raportări financiare și scindări / acțiuni gratuite.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 self-start dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'Toate' },
                  { id: 'ex_dividend', label: 'Ex-dividend' },
                  { id: 'payment', label: 'Plăți' },
                  { id: 'earnings', label: 'Raportări' },
                  { id: 'split', label: 'Scindări' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCalendarFilter(tab.id)}
                  className={`min-h-8 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    calendarFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
            {filteredCalendar.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Niciun eveniment pentru filtrul selectat.
              </p>
            ) : (
              filteredCalendar.slice(0, 20).map((ev) => {
                const typeText =
                  ev.type === 'ex_dividend'
                    ? 'Ex-dividend'
                    : ev.type === 'payment'
                      ? 'Plată dividend'
                      : ev.type === 'earnings'
                        ? 'Raport financiar'
                        : 'Scindare / Gratuit';
                const typeColor =
                  ev.type === 'payment'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : ev.type === 'ex_dividend'
                      ? 'text-blue-700 dark:text-blue-400'
                      : ev.type === 'split'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-700 dark:text-slate-300';

                return (
                  <div key={ev.id} className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatDateRo(ev.date)}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span className={`font-semibold ${typeColor}`}>{typeText}</span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <button
                          type="button"
                          onClick={() => onSelectTicker(ev.ticker)}
                          className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          {ev.ticker}
                        </button>
                        {ev.inPortfolio ? (
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            · În portofoliu
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{ev.detailRo}</p>
                    </div>
                    {ev.estimatedNetDisplay !== undefined ? (
                      <div className="shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{formatMoney(ev.estimatedNetDisplay, portfolio.displayCurrency)} net
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Evidențiere automată schimbări de dividend */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Modificări recente ale dividendelor
              </h2>
              <ExplanationTrigger
                termId="dividendChanges"
                label="Schimbări automate ale dividendelor"
                onExplain={onExplain}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Detectare automată a majorărilor, tăierilor sau suspendărilor (companiile din portofoliu apar primele).
            </p>
          </div>

          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
            {dividendChanges.map((ev) => {
              const isCut = ev.changeType === 'taiat' || ev.changeType === 'suspendat';
              return (
                <div key={`${ev.ticker}-${ev.effectiveDate}`} className="space-y-1.5 py-3 first:pt-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {isCut ? (
                        <TrendingDown className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />
                      ) : (
                        <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectTicker(ev.ticker)}
                        className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {ev.ticker}
                      </button>
                      <span className="text-slate-700 dark:text-slate-200">{ev.companyName}</span>
                      {ev.inPortfolio ? (
                        <span className="font-medium text-blue-600 dark:text-blue-400">· Deținut</span>
                      ) : null}
                    </div>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        isCut
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {ev.changeType === 'suspendat'
                        ? 'SUSPENDAT'
                        : ev.changeType === 'taiat'
                          ? `TĂIAT (${formatPercent(ev.changePercent, 1, true)})`
                          : `CRESCUT (${formatPercent(ev.changePercent, 1, true)})`}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    DPS anual: {formatMoney(ev.previousAnnualDps, ev.currency)} →{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {formatMoney(ev.newAnnualDps, ev.currency)}
                    </strong>{' '}
                    · {formatDateRo(ev.effectiveDate)}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {ev.reasonRo}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 6. Simulator „Ce-ar fi dacă adaug X?” */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Simulare „Ce-ar fi dacă adaug X?”
                </h2>
                <ExplanationTrigger
                  termId="whatIfSimulator"
                  label="Simulator Ce-ar fi dacă adaug X"
                  onExplain={onExplain}
                />
              </div>
              <SourceAttribution source="Calcule deterministe pe portofoliul activ" lastUpdated={new Date().toISOString().slice(0, 10)} />
            </div>
          </div>

          {onQuickAddTransaction && whatIfResult && whatIfResult.addedShares > 0 ? (
            <button
              type="button"
              onClick={handleQuickAddWhatIf}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Adaugă în portofoliu</span>
            </button>
          ) : null}
        </div>

        {addedNotice ? (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            {addedNotice}
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Instrument de adăugat
              </span>
              <select
                aria-label="Alege simbolul pentru simularea Ce-ar fi dacă"
                value={whatIfTicker}
                onChange={(e) => {
                  setWhatIfTicker(e.target.value);
                  setAddedNotice(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.ticker} value={c.ticker}>
                    {c.ticker} — {c.name} ({formatMoney(c.currentPrice, c.currency)})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Număr de acțiuni / unități de adăugat
              </span>
              <input
                type="number"
                min="0"
                step="1"
                aria-label="Număr acțiuni simulate Ce-ar fi dacă"
                value={whatIfShares}
                onChange={(e) => {
                  setWhatIfShares(e.target.value);
                  setAddedNotice(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            {whatIfResult ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-slate-500 dark:text-slate-400">Cost estimat achiziție</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatMoney(whatIfResult.addedCostDisplay, portfolio.displayCurrency)}
                </div>
              </div>
            ) : null}
          </div>

          {whatIfResult ? (
            <div className="space-y-4 lg:col-span-8">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Venit net / an</div>
                  <div className="mt-1 font-mono text-xs text-slate-500 line-through dark:text-slate-400">
                    {formatMoney(whatIfResult.before.annualNetDividend, portfolio.displayCurrency)}
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatMoney(whatIfResult.after.annualNetDividend, portfolio.displayCurrency)}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Venit net / lună</div>
                  <div className="mt-1 font-mono text-xs text-slate-500 line-through dark:text-slate-400">
                    {formatMoney(whatIfResult.before.monthlyNetDividend, portfolio.displayCurrency)}
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatMoney(whatIfResult.after.monthlyNetDividend, portfolio.displayCurrency)}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Randament / YoC</div>
                  <div className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                    Yield: {formatPercent(whatIfResult.before.currentYieldPercent, 2)} →{' '}
                    <strong>{formatPercent(whatIfResult.after.currentYieldPercent, 2)}</strong>
                  </div>
                  <div className="font-mono text-xs text-blue-700 dark:text-blue-400">
                    YoC: {formatPercent(whatIfResult.before.yieldOnCostPercent, 2)} →{' '}
                    <strong>{formatPercent(whatIfResult.after.yieldOnCostPercent, 2)}</strong>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Progres obiectiv</div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {whatIfResult.before.goalProgressPercent ?? 0}% →{' '}
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {whatIfResult.after.goalProgressPercent ?? 0}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Avertismente: {whatIfResult.before.breachesCount} → {whatIfResult.after.breachesCount}
                  </div>
                </div>
              </div>

              {whatIfResult.after.newOrWorsenedWarnings.length > 0 ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
                  <strong>Atenție concentrare nouă:</strong>{' '}
                  {whatIfResult.after.newOrWorsenedWarnings.join(' · ')}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-2 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Noua alocare pe Sectoare
                  </div>
                  <AllocationBarList
                    slices={whatIfResult.after.bySector.slice(0, 4)}
                    currency={portfolio.displayCurrency}
                  />
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-2 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Noua alocare pe Tip de activ
                  </div>
                  <AllocationBarList
                    slices={whatIfResult.after.byAssetType}
                    currency={portfolio.displayCurrency}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
