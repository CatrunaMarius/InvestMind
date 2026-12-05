/**
 * Modulul de Analiză a Portofoliului (InvestMind):
 * - Randament: Total, CAGR, TWR, XIRR
 * - Risc: Volatilitate, Max Drawdown, Beta, Sharpe, Sortino, VaR istoric (95%)
 * - Comparare benchmark (S&P 500, MSCI World, BET) cu grafic Base 100
 * - Matrice de corelații (heatmap) și alerte de concentrare excesivă configurabile
 * - Plan de rebalansare pe alocări țintă
 * - Simulări Monte Carlo cu intervale de încredere și avertisment că NU sunt predicții
 * - Explicații educative în română cu exemplu numeric („?”) pe fiecare indicator
 */
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  RefreshCw,
} from 'lucide-react';
import { BENCHMARK_LIST, BENCHMARKS } from '../../data/benchmarks';
import type {
  BenchmarkComparisonPoint,
  BenchmarkId,
  CompanyProfile,
  ConcentrationThresholds,
  PortfolioAccount,
  PortfolioSummary,
  Transaction,
} from '../../types/finance';
import {
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import {
  buildBenchmarkComparison,
  calculateCorrelationMatrix,
  calculateRebalancePlan,
  calculateReturnMetrics,
  calculateRiskMetrics,
  evaluateConcentrationBreaches,
  runMonteCarloSimulation,
} from '../../utils/portfolioAnalytics';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';
import { PortfolioSwitcherBar } from '../portfolio/PortfolioSwitcherBar';
import { MarketDropSimulatorSection } from './MarketDropSimulatorSection';
import { MonteCarloChart } from './MonteCarloChart';
import { SectorIndustryExposureSection } from './SectorIndustryExposureSection';

interface AnalyticsViewProps {
  summary: PortfolioSummary;
  transactions: Transaction[];
  companiesByTicker: Record<string, CompanyProfile>;
  portfolios?: PortfolioAccount[];
  activePortfolioId?: string;
  onSelectPortfolio?: (id: string) => void;
  onCreatePortfolio?: (name: string, description?: string) => void;
  onRenamePortfolio?: (id: string, name: string) => void;
  onDeletePortfolio?: (id: string) => void;
  thresholds: ConcentrationThresholds;
  onChangeThresholds: (next: ConcentrationThresholds) => void;
  targetWeights: Record<string, number>;
  onChangeTargetWeights: (next: Record<string, number>) => void;
  onInspectCompany: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

function BenchmarkComparisonChart({
  points,
  benchmarkName,
}: {
  points: BenchmarkComparisonPoint[];
  benchmarkName: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="flex h-60 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
        Adaugă cel puțin o poziție cu istoric de preț pentru a compara portofoliul cu benchmark-ul.
      </div>
    );
  }

  const width = 700;
  const height = 240;
  const padLeft = 14;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = points.flatMap((p) => [p.portfolioIndex, p.benchmarkIndex]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = rawMax - rawMin || 10;
  const minVal = rawMin - span * 0.08;
  const maxVal = rawMax + span * 0.08;

  const toX = (i: number) => padLeft + (i / (points.length - 1)) * plotW;
  const toY = (v: number) => padTop + ((maxVal - v) / (maxVal - minVal || 1)) * plotH;

  const portPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.portfolioIndex).toFixed(1)}`)
    .join(' ');
  const benchPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.benchmarkIndex).toFixed(1)}`)
    .join(' ');

  const activeIdx =
    hoverIdx !== null ? Math.min(points.length - 1, Math.max(0, hoverIdx)) : points.length - 1;
  const active = points[activeIdx];
  const baseLineY = toY(100);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="font-medium text-slate-900 dark:text-slate-100">
            {formatDateRo(active.date)}
          </span>
          <span className="tabular-nums">
            Portofoliu:{' '}
            <strong className="font-mono text-blue-600 dark:text-blue-400">
              {formatNumber(active.portfolioIndex, 1)} ({formatPercent(active.portfolioReturnPercent, 2, true)})
            </strong>
          </span>
          <span className="tabular-nums">
            {benchmarkName}:{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">
              {formatNumber(active.benchmarkIndex, 1)} ({formatPercent(active.benchmarkReturnPercent, 2, true)})
            </strong>
          </span>
        </div>
        <span className="text-slate-400 dark:text-slate-500">Bază 100 la începutul ferestrei (1A)</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`Comparare portofoliu cu ${benchmarkName}`}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padTop + plotH * ratio;
          return (
            <line
              key={ratio}
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeDasharray="3 3"
            />
          );
        })}

        {baseLineY >= padTop && baseLineY <= padTop + plotH ? (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={baseLineY}
            y2={baseLineY}
            stroke="#94a3b8"
            strokeWidth="1"
            strokeOpacity="0.6"
          />
        ) : null}

        <path
          d={benchPath}
          fill="none"
          stroke="#64748b"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        <path
          d={portPath}
          fill="none"
          stroke="#2563eb"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        <line
          x1={toX(activeIdx)}
          x2={toX(activeIdx)}
          y1={padTop}
          y2={padTop + plotH}
          stroke="#94a3b8"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <circle
          cx={toX(activeIdx)}
          cy={toY(active.portfolioIndex)}
          r="4.5"
          fill="#2563eb"
          stroke="#ffffff"
          strokeWidth="2"
        />
        <circle
          cx={toX(activeIdx)}
          cy={toY(active.benchmarkIndex)}
          r="3.5"
          fill="#64748b"
          stroke="#ffffff"
          strokeWidth="1.5"
        />

        <text
          x={padLeft}
          y={height - 6}
          fontSize="11"
          fill="currentColor"
          className="font-mono text-slate-400 dark:text-slate-500"
        >
          {formatDateRo(points[0].date)}
        </text>
        <text
          x={width - padRight}
          y={height - 6}
          textAnchor="end"
          fontSize="11"
          fill="currentColor"
          className="font-mono text-slate-400 dark:text-slate-500"
        >
          {formatDateRo(points[points.length - 1].date)}
        </text>

        {points.map((_, idx) => {
          const sliceW = plotW / points.length;
          return (
            <rect
              key={idx}
              x={padLeft + idx * sliceW}
              y={0}
              width={sliceW}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 bg-blue-600" aria-hidden="true" />
          Portofoliul meu (Base 100)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 border-t-2 border-dashed border-slate-500" aria-hidden="true" />
          {benchmarkName} (Base 100)
        </span>
      </div>
    </div>
  );
}

function getCorrelationCellClass(val: number, isDiagonal: boolean): string {
  if (isDiagonal) {
    return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }
  if (val >= 0.75) {
    return 'bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-200';
  }
  if (val >= 0.45) {
    return 'bg-blue-100 text-blue-950 dark:bg-blue-950/60 dark:text-blue-200';
  }
  if (val >= 0) {
    return 'bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200';
  }
  return 'bg-emerald-100 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-200';
}

export function AnalyticsView({
  summary,
  transactions,
  companiesByTicker,
  portfolios,
  activePortfolioId,
  onSelectPortfolio,
  onCreatePortfolio,
  onRenamePortfolio,
  onDeletePortfolio,
  thresholds,
  onChangeThresholds,
  targetWeights,
  onChangeTargetWeights,
  onInspectCompany,
  onExplain,
}: AnalyticsViewProps) {
  const [selectedBenchmark, setSelectedBenchmark] = useState<BenchmarkId>('SP500');
  const [riskFreeRate, setRiskFreeRate] = useState<number>(4.0);
  const [additionalCash, setAdditionalCash] = useState<number>(0);

  // Parametri simulare Monte Carlo
  const [mcYears, setMcYears] = useState<number>(10);
  const [mcMonthlyContrib, setMcMonthlyContrib] = useState<number>(250);
  const [mcExpectedReturn, setMcExpectedReturn] = useState<number>(8.5);
  const [mcVolatility, setMcVolatility] = useState<number>(16.0);
  const [mcSeed, setMcSeed] = useState<number>(20261201);

  const benchmark = BENCHMARKS[selectedBenchmark];

  const returnMetrics = useMemo(
    () => calculateReturnMetrics(transactions, summary, companiesByTicker),
    [transactions, summary, companiesByTicker],
  );

  const benchmarkComparison = useMemo(
    () => buildBenchmarkComparison(summary, companiesByTicker, benchmark),
    [summary, companiesByTicker, benchmark],
  );

  const riskMetrics = useMemo(
    () => calculateRiskMetrics(summary, companiesByTicker, benchmark, riskFreeRate),
    [summary, companiesByTicker, benchmark, riskFreeRate],
  );

  const correlationMatrix = useMemo(
    () => calculateCorrelationMatrix(summary, companiesByTicker),
    [summary, companiesByTicker],
  );

  const concentrationBreaches = useMemo(
    () => evaluateConcentrationBreaches(summary, thresholds),
    [summary, thresholds],
  );

  const rebalancePlan = useMemo(
    () => calculateRebalancePlan(summary, targetWeights, additionalCash),
    [summary, targetWeights, additionalCash],
  );

  const monteCarlo = useMemo(
    () =>
      runMonteCarloSimulation({
        initialValue: summary.totalValue,
        monthlyContribution: mcMonthlyContrib,
        expectedReturnPercent: mcExpectedReturn,
        volatilityPercent: mcVolatility,
        years: mcYears,
        simulations: 500,
        seed: mcSeed,
      }),
    [summary.totalValue, mcMonthlyContrib, mcExpectedReturn, mcVolatility, mcYears, mcSeed],
  );

  const applyEqualTargetWeights = () => {
    if (summary.positions.length === 0) return;
    const equal = Number((100 / summary.positions.length).toFixed(1));
    const next: Record<string, number> = {};
    summary.positions.forEach((p, idx) => {
      if (idx === summary.positions.length - 1) {
        const prevSum = equal * (summary.positions.length - 1);
        next[p.ticker] = Number((100 - prevSum).toFixed(1));
      } else {
        next[p.ticker] = equal;
      }
    });
    onChangeTargetWeights(next);
  };

  const applyCurrentTargetWeights = () => {
    const next: Record<string, number> = {};
    summary.positions.forEach((p) => {
      next[p.ticker] = Number(p.weightPercent.toFixed(1));
    });
    onChangeTargetWeights(next);
  };

  const renderHelpButton = (guideKey: string, label: string, currentValueText?: string) => {
    if (!onExplain) return null;
    return (
      <button
        type="button"
        onClick={() => onExplain(guideKey, currentValueText)}
        aria-label={`Explicație și exemplu numeric pentru ${label}`}
        data-explain-term={guideKey}
        className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-blue-950/60 dark:hover:text-blue-400"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
    );
  };

  const targetSumDiff = Math.abs(rebalancePlan.totalTargetPercent - 100);

  return (
    <div className="space-y-6">
      {/* Antet modul */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Analiză avansată a portofoliului
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Metrici de randament (TWR, XIRR, CAGR), risc ajustat, corelații, rebalansare și simulări Monte Carlo. Apasă pe „?” pentru explicația și exemplul numeric al fiecărui indicator.
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          Valoare analizată:{' '}
          <strong className="font-mono text-slate-900 dark:text-slate-100">
            {formatMoney(summary.totalValue, summary.displayCurrency)}
          </strong>{' '}
          ({summary.positions.length} poziții)
        </div>
      </div>

      {portfolios && activePortfolioId && onSelectPortfolio ? (
        <PortfolioSwitcherBar
          portfolios={portfolios}
          activePortfolioId={activePortfolioId}
          onSelectPortfolio={onSelectPortfolio}
          onCreatePortfolio={onCreatePortfolio}
          onRenamePortfolio={onRenamePortfolio}
          onDeletePortfolio={onDeletePortfolio}
        />
      ) : null}

      {/* 1. Indicatori de Randament */}
      <section className="space-y-3" aria-label="Indicatori de randament">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Randament portofoliu
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Orizont de la prima tranzacție: {formatNumber(returnMetrics.yearsSpan, 2)} ani
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Randament total */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Randament total
              </span>
              {renderHelpButton(
                'totalReturn',
                'Randament total',
                formatPercent(returnMetrics.totalReturnPercent, 2, true),
              )}
            </div>
            <div
              className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                returnMetrics.totalReturnPercent >= 0
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatPercent(returnMetrics.totalReturnPercent, 2, true)}
            </div>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {formatMoney(returnMetrics.totalReturnValue, summary.displayCurrency)} profit net
            </p>
          </div>

          {/* CAGR */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Randament anualizat (CAGR)
              </span>
              {renderHelpButton(
                'cagr',
                'CAGR',
                returnMetrics.cagrPercent !== null
                  ? formatPercent(returnMetrics.cagrPercent, 2, true)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {returnMetrics.cagrPercent !== null
                ? formatPercent(returnMetrics.cagrPercent, 2, true)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Rată compusă medie anuală
            </p>
          </div>

          {/* TWR */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                TWR (Time-Weighted)
              </span>
              {renderHelpButton(
                'twr',
                'TWR',
                returnMetrics.twrPercent !== null
                  ? formatPercent(returnMetrics.twrPercent, 2, true)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {returnMetrics.twrPercent !== null
                ? formatPercent(returnMetrics.twrPercent, 2, true)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Independent de momentul depunerilor
            </p>
          </div>

          {/* XIRR */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                XIRR (ponderat cu banii)
              </span>
              {renderHelpButton(
                'xirr',
                'XIRR',
                returnMetrics.xirrPercent !== null
                  ? formatPercent(returnMetrics.xirrPercent, 2, true)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {returnMetrics.xirrPercent !== null
                ? formatPercent(returnMetrics.xirrPercent, 2, true)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Include calendarul exact al depunerilor
            </p>
          </div>
        </div>
      </section>

      {/* 2. Indicatori de Risc */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Risc și calitate ajustată la risc
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Calculat pe seria de 1 an a pozițiilor curente raportată la benchmark-ul {benchmark.name}.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="risk-free-input" className="text-slate-600 dark:text-slate-300">
              Rată fără risc (%/an):
            </label>
            <ExplanationTrigger
              termId="yieldCurve"
              label="Curba randamentelor și rata fără risc"
              valueText={`${formatNumber(riskFreeRate, 2)}%`}
              onExplain={onExplain}
            />
            <input
              id="risk-free-input"
              type="number"
              step="0.25"
              min="0"
              max="15"
              value={riskFreeRate}
              onChange={(e) => setRiskFreeRate(Math.max(0, Number(e.target.value) || 0))}
              className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {/* Volatilitate */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Volatilitate anualizată
              </span>
              {renderHelpButton(
                'volatility',
                'Volatilitate anualizată',
                riskMetrics.volatilityPercent !== null
                  ? `${formatNumber(riskMetrics.volatilityPercent, 2)}%`
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {riskMetrics.volatilityPercent !== null
                ? `${formatNumber(riskMetrics.volatilityPercent, 2)}%`
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Deviație standard anuală
            </p>
          </div>

          {/* Max Drawdown */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Drawdown maxim
              </span>
              {renderHelpButton(
                'maxDrawdown',
                'Drawdown maxim',
                riskMetrics.maxDrawdownPercent !== null
                  ? formatPercent(riskMetrics.maxDrawdownPercent, 2)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-red-600 dark:text-red-400">
              {riskMetrics.maxDrawdownPercent !== null
                ? formatPercent(riskMetrics.maxDrawdownPercent, 2)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {riskMetrics.maxDrawdownPeriod ?? 'Vârf → minim (1A)'}
            </p>
          </div>

          {/* Beta */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Beta vs {benchmark.name}
              </span>
              {renderHelpButton(
                'beta',
                'Beta',
                riskMetrics.beta !== null ? formatNumber(riskMetrics.beta, 2) : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {riskMetrics.beta !== null ? formatNumber(riskMetrics.beta, 2) : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Sensibilitate la indice
            </p>
          </div>

          {/* Sharpe */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Rata Sharpe
              </span>
              {renderHelpButton(
                'sharpe',
                'Rata Sharpe',
                riskMetrics.sharpeRatio !== null
                  ? formatNumber(riskMetrics.sharpeRatio, 2)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {riskMetrics.sharpeRatio !== null
                ? formatNumber(riskMetrics.sharpeRatio, 2)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Exces randament / risc total
            </p>
          </div>

          {/* Sortino */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Rata Sortino
              </span>
              {renderHelpButton(
                'sortino',
                'Rata Sortino',
                riskMetrics.sortinoRatio !== null
                  ? formatNumber(riskMetrics.sortinoRatio, 2)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {riskMetrics.sortinoRatio !== null
                ? formatNumber(riskMetrics.sortinoRatio, 2)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Penalizează doar scăderile
            </p>
          </div>

          {/* VaR 95% */}
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                VaR istoric (95%)
              </span>
              {renderHelpButton(
                'var95',
                'VaR istoric 95%',
                riskMetrics.var95Percent !== null
                  ? formatPercent(riskMetrics.var95Percent, 2)
                  : UNAVAILABLE_LABEL,
              )}
            </div>
            <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">
              {riskMetrics.var95Percent !== null
                ? formatPercent(riskMetrics.var95Percent, 2)
                : UNAVAILABLE_LABEL}
            </div>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {riskMetrics.var95Value !== null
                ? `~${formatMoney(riskMetrics.var95Value, summary.displayCurrency, 0)} / interval`
                : UNAVAILABLE_LABEL}
            </p>
          </div>
        </div>
      </section>

      {/* Simulator scădere ipotetică de piață (Stress Test) */}
      <MarketDropSimulatorSection
        summary={summary}
        companiesByTicker={companiesByTicker}
        benchmark={benchmark}
        onInspectCompany={onInspectCompany}
        onExplain={onExplain}
      />

      {/* 3. Comparare cu un benchmark */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Comparare cu benchmark ({benchmark.name})
              </h2>
              <ExplanationTrigger
                termId="benchmarkComparison"
                label="Compararea cu benchmark-ul"
                valueText={
                  benchmarkComparison.alphaPercent !== null
                    ? formatPercent(benchmarkComparison.alphaPercent, 2, true)
                    : undefined
                }
                onExplain={onExplain}
              />
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {benchmark.descriptionRo}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {BENCHMARK_LIST.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBenchmark(b.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  selectedBenchmark === b.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>

        <BenchmarkComparisonChart
          points={benchmarkComparison.points}
          benchmarkName={benchmark.name}
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span>
              Diferență față de benchmark (Alpha 1A):{' '}
              <strong
                className={`font-mono ${
                  (benchmarkComparison.alphaPercent ?? 0) >= 0
                    ? 'text-green-600 dark:text-green-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {benchmarkComparison.alphaPercent !== null
                  ? formatPercent(benchmarkComparison.alphaPercent, 2, true)
                  : UNAVAILABLE_LABEL}
              </strong>
            </span>
            <span>
              Beta (β):{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {riskMetrics.beta !== null ? formatNumber(riskMetrics.beta, 2) : UNAVAILABLE_LABEL}
              </strong>
            </span>
          </div>
          <SourceAttribution source={benchmark.source} lastUpdated={benchmark.lastUpdated} />
        </div>
      </section>

      {/* 4. Corelații (Heatmap) & Alertă concentrare excesivă */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Heatmap Corelații */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Matrice de corelații între poziții (Heatmap)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Corelație Pearson pe 1 an (-1 = mișcări opuse, 0 = independente, +1 = mișcări identice).
              </p>
            </div>
            {renderHelpButton('correlation', 'Corelație între poziții')}
          </div>

          {correlationMatrix.tickers.length < 2 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Sunt necesare cel puțin 2 poziții cu istoric de preț pentru a calcula corelațiile.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center font-mono text-xs tabular-nums">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-slate-500 dark:text-slate-400">Ticker</th>
                    {correlationMatrix.tickers.map((colTicker) => (
                      <th
                        key={colTicker}
                        className="p-2 font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {colTicker}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {correlationMatrix.tickers.map((rowTicker, rIdx) => (
                    <tr key={rowTicker}>
                      <th className="p-2 text-left font-semibold text-slate-800 dark:text-slate-200">
                        {rowTicker}
                      </th>
                      {correlationMatrix.matrix[rIdx].map((val, cIdx) => {
                        const isDiag = rIdx === cIdx;
                        return (
                          <td key={`${rowTicker}-${correlationMatrix.tickers[cIdx]}`} className="p-1">
                            <div
                              className={`rounded-md px-2 py-2 font-semibold ${getCorrelationCellClass(
                                val,
                                isDiag,
                              )}`}
                              title={`${rowTicker} vs ${correlationMatrix.tickers[cIdx]}: ${val.toFixed(2)}`}
                            >
                              {val.toFixed(2)}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-200 dark:bg-emerald-900" aria-hidden="true" />
              Negativă (&lt; 0)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-sky-100 dark:bg-sky-900" aria-hidden="true" />
              Scăzută (0 – 0,44)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-200 dark:bg-blue-900" aria-hidden="true" />
              Moderată (0,45 – 0,74)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-200 dark:bg-amber-900" aria-hidden="true" />
              Ridicată (≥ 0,75)
            </span>
          </div>
        </section>

        {/* Alertă concentrare excesivă */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Alertă concentrare excesivă
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Setează ponderea maximă admisă pe companie, sector și țară.
              </p>
            </div>
            {renderHelpButton(
              'concentration',
              'Alertă concentrare excesivă',
              `${concentrationBreaches.length} depășiri`,
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="max-company-pct"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Max Companie (%)
              </label>
              <input
                id="max-company-pct"
                type="number"
                min="5"
                max="100"
                step="1"
                value={thresholds.maxCompanyPercent}
                onChange={(e) =>
                  onChangeThresholds({
                    ...thresholds,
                    maxCompanyPercent: Math.max(1, Number(e.target.value) || 25),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="max-sector-pct"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Max Sector (%)
              </label>
              <input
                id="max-sector-pct"
                type="number"
                min="5"
                max="100"
                step="1"
                value={thresholds.maxSectorPercent}
                onChange={(e) =>
                  onChangeThresholds({
                    ...thresholds,
                    maxSectorPercent: Math.max(1, Number(e.target.value) || 35),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="max-country-pct"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Max Țară (%)
              </label>
              <input
                id="max-country-pct"
                type="number"
                min="5"
                max="100"
                step="1"
                value={thresholds.maxCountryPercent}
                onChange={(e) =>
                  onChangeThresholds({
                    ...thresholds,
                    maxCountryPercent: Math.max(1, Number(e.target.value) || 60),
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {concentrationBreaches.length === 0 ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-green-200 bg-green-50/70 p-3.5 text-xs text-green-900 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Portofoliul respectă toate pragurile configurate (nicio companie, sector sau țară nu depășește limita setată).
                </span>
              </div>
            ) : (
              concentrationBreaches.map((b) => (
                <div
                  key={`${b.dimension}-${b.label}`}
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-xs dark:border-amber-800/60 dark:bg-amber-950/30"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="font-semibold text-amber-950 dark:text-amber-100">
                        {b.dimension}: {b.label}
                      </div>
                      <p className="mt-0.5 text-amber-900/80 dark:text-amber-200/80">
                        Pondere actuală{' '}
                        <strong className="font-mono">{formatNumber(b.actualPercent, 1)}%</strong>{' '}
                        vs prag <strong className="font-mono">{formatNumber(b.thresholdPercent, 0)}%</strong>
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono font-bold tabular-nums text-amber-800 dark:text-amber-300">
                    +{formatNumber(b.excessPercent, 1)}%
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 4b. Expunere interactivă pe sectoare economice și industrii (Treemap / Radar) */}
      <SectorIndustryExposureSection
        summary={summary}
        companiesByTicker={companiesByTicker}
        thresholds={thresholds}
        onInspectCompany={onInspectCompany}
        onExplain={onExplain}
      />

      {/* 5. Calculator Rebalansare */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex items-start gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Plan de rebalansare pe alocare țintă
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Configurează procentele dorite pentru fiecare poziție și vezi exact ce trebuie cumpărat sau vândut.
              </p>
            </div>
            {renderHelpButton('rebalancing', 'Rebalansare țintă')}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="rebalance-cash-input" className="text-slate-600 dark:text-slate-300">
                Numerar nou ({summary.displayCurrency}):
              </label>
              <input
                id="rebalance-cash-input"
                type="number"
                min="0"
                step="50"
                value={additionalCash}
                onChange={(e) => setAdditionalCash(Math.max(0, Number(e.target.value) || 0))}
                className="w-28 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={applyEqualTargetWeights}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Alocare egală
            </button>
            <button
              type="button"
              onClick={applyCurrentTargetWeights}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Copiază alocarea curentă
            </button>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="tabular-nums text-slate-600 dark:text-slate-300">
            Total alocări țintă:{' '}
            <strong
              className={`font-mono ${
                targetSumDiff <= 0.5
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {formatNumber(rebalancePlan.totalTargetPercent, 1)}%
            </strong>
            {targetSumDiff > 0.5 ? ' (recomandat să însumeze exact 100%)' : ' (echilibrat 100%)'}
          </span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Valoare țintă totală: {formatMoney(rebalancePlan.targetPortfolioValue, summary.displayCurrency)}
          </span>
        </div>

        {rebalancePlan.rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Adaugă poziții în portofoliu pentru a genera un plan de rebalansare.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Companie</th>
                  <th className="px-3 py-2.5 text-right">Valoare curentă</th>
                  <th className="px-3 py-2.5 text-right">Pondere curentă</th>
                  <th className="px-3 py-2.5 text-right">Țintă (%)</th>
                  <th className="px-3 py-2.5 text-right">Valoare țintă</th>
                  <th className="py-2.5 pl-3 text-right">Acțiune recomandată</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rebalancePlan.rows.map((row) => (
                  <tr key={row.ticker} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => onInspectCompany(row.ticker)}
                        className="text-left hover:underline"
                      >
                        <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {row.ticker}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.companyName}
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatMoney(row.currentValue, summary.displayCurrency)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(row.currentWeightPercent, 1)}%
                    </td>
                    <td className="px-3 py-3 text-right">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        aria-label={`Pondere țintă pentru ${row.ticker}`}
                        value={row.targetWeightPercent}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          onChangeTargetWeights({
                            ...targetWeights,
                            [row.ticker]: val,
                          });
                        }}
                        className="w-20 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatMoney(row.targetValue, summary.displayCurrency)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono text-xs font-semibold tabular-nums">
                      {row.action === 'BUY' ? (
                        <span className="text-green-600 dark:text-green-400">
                          Cumpără {formatMoney(row.deltaValue, summary.displayCurrency, 0)} (~
                          {formatNumber(row.estimatedShares, 2)} acț.)
                        </span>
                      ) : row.action === 'SELL' ? (
                        <span className="text-red-600 dark:text-red-400">
                          Vinde {formatMoney(Math.abs(row.deltaValue), summary.displayCurrency, 0)} (~
                          {formatNumber(row.estimatedShares, 2)} acț.)
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Păstrează</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 6. Simulări Monte Carlo */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex items-start gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Simulări Monte Carlo ({monteCarlo.simulations} scenarii)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Intervale statistice de evoluție viitoare (P10 pesimist, P50 mediană, P90 optimist) pornind de la valoarea curentă a portofoliului.
              </p>
            </div>
            {renderHelpButton(
              'monteCarlo',
              'Simulări Monte Carlo',
              `P50: ${formatMoney(monteCarlo.finalP50, summary.displayCurrency, 0)}`,
            )}
          </div>

          <button
            type="button"
            onClick={() => setMcSeed((s) => s + 17)}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rulează o nouă simulare</span>
          </button>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-lg border border-slate-200 p-4 lg:col-span-4 dark:border-slate-800">
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Orizont simulare
              </span>
              <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {[5, 10, 20, 30].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setMcYears(yr)}
                    className={`rounded-md py-1 text-xs font-medium transition-colors ${
                      mcYears === yr
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {yr} ani
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="mc-monthly-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Contribuție lunară ({summary.displayCurrency})
              </label>
              <input
                id="mc-monthly-input"
                type="number"
                min="0"
                step="50"
                value={mcMonthlyContrib}
                onChange={(e) => setMcMonthlyContrib(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center gap-1">
                  <label
                    htmlFor="mc-return-input"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Randament așteptat (%/an)
                  </label>
                  <ExplanationTrigger
                    termId="inflation"
                    label="Inflație și randament real"
                    onExplain={onExplain}
                  />
                </div>
                <input
                  id="mc-return-input"
                  type="number"
                  min="-10"
                  max="30"
                  step="0.5"
                  value={mcExpectedReturn}
                  onChange={(e) => setMcExpectedReturn(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="mc-vol-input"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Volatilitate (%/an)
                </label>
                <input
                  id="mc-vol-input"
                  type="number"
                  min="1"
                  max="60"
                  step="0.5"
                  value={mcVolatility}
                  onChange={(e) => setMcVolatility(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
              <div>
                <span className="text-slate-500 dark:text-slate-400">P10 (pesimist)</span>
                <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatMoney(monteCarlo.finalP10, summary.displayCurrency, 0)}
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">P50 (mediană)</span>
                <div className="mt-0.5 font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {formatMoney(monteCarlo.finalP50, summary.displayCurrency, 0)}
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">P90 (optimist)</span>
                <div className="mt-0.5 font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                  {formatMoney(monteCarlo.finalP90, summary.displayCurrency, 0)}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8">
            <MonteCarloChart points={monteCarlo.points} currency={summary.displayCurrency} />
          </div>
        </div>

        {/* Disclaimer explicit că simulările nu sunt predicții */}
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <p>
            <strong className="text-slate-900 dark:text-slate-100">
              Notă educativă importantă — Simulările Monte Carlo NU sunt predicții:
            </strong>{' '}
            Rezultatele reprezintă exclusiv ilustrări statistice generate pe baza ipotezelor introduse de tine (randament mediu și volatilitate constante). Piețele reale pot înregistra crize prelungite, schimbări de regim macroeconomic și evoluții în afara intervalului P10–P90.
          </p>
        </div>
      </section>
    </div>
  );
}
