/**
 * Modulul „Economie”:
 * - Date macroeconomice multi-sursă (FRED, BCE, Eurostat, BNR, INS) cu grafic istoric 18 luni,
 *   ultima valoare, data publicării, cod serie și explicații „?”.
 * - Dashboard „Starea economiei”: clasificare transparentă pe 7 reguli (Expansiune / Încetinire /
 *   Recesiune / Recuperare) + 3 semnale separate, clar etichetate ca estimări bazate pe reguli.
 * - Legătura cu portofoliul: expunere pe sectoare, dobânzi, inflație și curs valutar.
 * - Scenarii „Ce se întâmplă dacă” (Dobânzi +1%, Recesiune, Inflație ridicată).
 * - Calendar economic cu filtre după importanță și regiune.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Database,
  Globe2,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { MACRO_PROVIDER_OPTIONS } from '../../services/macroProvider';
import type {
  CurrencyCode,
  MacroDataProviderId,
  MacroIndicator,
  MacroIndicatorCategory,
  MacroScenarioId,
  MacroSnapshot,
  PortfolioSummary,
  CompanyProfile,
} from '../../types/finance';
import { formatDateRo, formatMoney, formatNumber, formatPercent } from '../../utils/formatters';
import {
  assessPortfolioMacroExposure,
  evaluateEconomicCycle,
  simulateMacroScenarios,
} from '../../utils/macroCycleEngine';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface EconomyViewProps {
  macroSnapshot: MacroSnapshot | null;
  providerId: MacroDataProviderId;
  loading: boolean;
  error: string | null;
  portfolio: PortfolioSummary;
  companiesByTicker: Record<string, CompanyProfile>;
  onChangeProvider: (id: MacroDataProviderId) => void;
  onRefresh: () => void;
  onExplain: (termId: string, valueText?: string) => void;
  onAskAiAboutMacro: () => void;
}

type CategoryFilter = 'ALL' | MacroIndicatorCategory;
type RegionFilter = 'ALL' | 'SUA' | 'Zona Euro' | 'România' | 'Global';
type CalendarImportanceFilter = 'ALL' | 'ridicata' | 'medie';
type CalendarRegionFilter = 'ALL' | 'SUA' | 'Zona Euro' | 'România';

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'ALL', label: 'Toate' },
  { id: 'inflation_rates', label: 'Inflație & Dobânzi' },
  { id: 'yield_credit', label: 'Curbă & Risc' },
  { id: 'growth_labor', label: 'Economie reală' },
  { id: 'fx_commodities', label: 'Valute & Mărfuri' },
  { id: 'market_valuation', label: 'Evaluare piață' },
];

const REGION_TABS: Array<{ id: RegionFilter; label: string }> = [
  { id: 'ALL', label: 'Toate regiunile' },
  { id: 'SUA', label: 'SUA' },
  { id: 'Zona Euro', label: 'Zona Euro' },
  { id: 'România', label: 'România' },
  { id: 'Global', label: 'Global' },
];

function formatMacroValue(ind: MacroIndicator, val: number = ind.latestValue): string {
  const num = formatNumber(val, ind.decimals);
  return ind.unit === '%' ? `${num}%` : `${num} ${ind.unit}`;
}

function buildPolylinePoints(
  values: number[],
  width: number,
  height: number,
  padding: number,
): {
  linePoints: string;
  areaPoints: string;
  min: number;
  max: number;
  zeroY: number | null;
} {
  if (values.length === 0) {
    return { linePoints: '', areaPoints: '', min: 0, max: 0, zeroY: null };
  }
  const minRaw = Math.min(...values);
  const maxRaw = Math.max(...values);
  const span = maxRaw - minRaw || 1;
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;

  const coords = values.map((v, idx) => {
    const x =
      values.length === 1 ? padding + innerW / 2 : padding + (idx / (values.length - 1)) * innerW;
    const y = padding + innerH - ((v - minRaw) / span) * innerH;
    return [x, y] as const;
  });

  const linePoints = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const bottomY = (padding + innerH).toFixed(1);
  const areaPoints = `${coords[0][0].toFixed(1)},${bottomY} ${linePoints} ${coords[coords.length - 1][0].toFixed(1)},${bottomY}`;

  const zeroY =
    minRaw < 0 && maxRaw > 0
      ? padding + innerH - ((0 - minRaw) / span) * innerH
      : null;

  return { linePoints, areaPoints, min: minRaw, max: maxRaw, zeroY };
}

function getPhaseTone(phase: string): string {
  switch (phase) {
    case 'expansiune':
      return 'text-green-600 dark:text-green-400';
    case 'recuperare':
      return 'text-blue-600 dark:text-blue-400';
    case 'recesiune':
      return 'text-red-600 dark:text-red-400';
    default:
      return 'text-amber-600 dark:text-amber-400';
  }
}

function getSeverityTone(severity: 'scazut' | 'moderat' | 'ridicat'): string {
  if (severity === 'ridicat') return 'text-red-600 dark:text-red-400';
  if (severity === 'moderat') return 'text-amber-600 dark:text-amber-400';
  return 'text-green-600 dark:text-green-400';
}

function formatMoneySigned(value: number, currency: CurrencyCode): string {
  const absFormatted = formatMoney(Math.abs(value), currency);
  if (value > 0) return `+${absFormatted}`;
  if (value < 0) return `-${absFormatted}`;
  return absFormatted;
}

export function EconomyView({
  macroSnapshot,
  providerId,
  loading,
  error,
  portfolio,
  companiesByTicker,
  onChangeProvider,
  onRefresh,
  onExplain,
  onAskAiAboutMacro,
}: EconomyViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('ALL');
  const [selectedIndicatorId, setSelectedIndicatorId] = useState<string>('yield_curve_10y_2y');
  const [showRulesAudit, setShowRulesAudit] = useState<boolean>(true);
  const [activeScenarioId, setActiveScenarioId] = useState<MacroScenarioId>('rates_plus_100bps');
  const [calendarImportance, setCalendarImportance] = useState<CalendarImportanceFilter>('ALL');
  const [calendarRegion, setCalendarRegion] = useState<CalendarRegionFilter>('ALL');

  const indicators = macroSnapshot?.indicators ?? [];

  const cycleAssessment = useMemo(
    () => evaluateEconomicCycle(indicators),
    [indicators],
  );

  const portfolioExposure = useMemo(
    () => assessPortfolioMacroExposure(portfolio, companiesByTicker, indicators),
    [portfolio, companiesByTicker, indicators],
  );

  const scenarios = useMemo(
    () => simulateMacroScenarios(portfolio, companiesByTicker, indicators),
    [portfolio, companiesByTicker, indicators],
  );

  const filteredIndicators = useMemo(() => {
    return indicators.filter((ind) => {
      if (categoryFilter !== 'ALL' && ind.category !== categoryFilter) return false;
      if (regionFilter !== 'ALL' && ind.region !== regionFilter) return false;
      return true;
    });
  }, [indicators, categoryFilter, regionFilter]);

  useEffect(() => {
    if (
      filteredIndicators.length > 0 &&
      !filteredIndicators.some((ind) => ind.id === selectedIndicatorId)
    ) {
      setSelectedIndicatorId(filteredIndicators[0].id);
    }
  }, [filteredIndicators, selectedIndicatorId]);

  const focusedIndicator = useMemo(() => {
    return (
      filteredIndicators.find((ind) => ind.id === selectedIndicatorId) ??
      indicators.find((ind) => ind.id === selectedIndicatorId) ??
      filteredIndicators[0] ??
      indicators[0] ??
      null
    );
  }, [filteredIndicators, indicators, selectedIndicatorId]);

  const activeScenario =
    scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0] ?? null;

  const filteredCalendar = useMemo(() => {
    const events = macroSnapshot?.calendar ?? [];
    return events.filter((ev) => {
      if (calendarImportance !== 'ALL' && ev.importance !== calendarImportance) return false;
      if (calendarRegion !== 'ALL' && ev.region !== calendarRegion) return false;
      return true;
    });
  }, [macroSnapshot?.calendar, calendarImportance, calendarRegion]);

  const indicatorById = useMemo(
    () => new Map(indicators.map((ind) => [ind.id, ind])),
    [indicators],
  );

  if (!macroSnapshot && loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        Se încarcă indicatorii macroeconomici și starea ciclului economic...
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Antet & Selector Provider Macro */}
      <header className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Globe2 className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Economie &amp; Ciclu Macro
            </h1>
            <ExplanationTrigger
              termId="economicCycle"
              label="Ciclul economic și regulile de clasificare"
              valueText={cycleAssessment.phaseLabel}
              onExplain={onExplain}
              size="md"
            />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Indicatori macro (FRED, BCE Data Portal, Eurostat, BNR, INS România), clasificare pe reguli transparente și impactul asupra portofoliului tău.
          </p>
          {macroSnapshot ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              <span>
                Sursă activă: <strong className="text-slate-700 dark:text-slate-200">{macroSnapshot.providerLabel}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>{macroSnapshot.fromCache ? 'Din cache (15 min)' : 'Actualizat la cerere'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateRo(macroSnapshot.fetchedAt)}</span>
            </div>
          ) : null}
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto">
          <label htmlFor="macro-provider-select" className="sr-only">
            Selector furnizor date macroeconomice
          </label>
          <div className="flex w-full max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 sm:w-auto dark:border-slate-700 dark:bg-slate-800">
            <Database className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <select
              id="macro-provider-select"
              value={providerId}
              onChange={(e) => onChangeProvider(e.target.value as MacroDataProviderId)}
              className="w-full min-w-0 max-w-full truncate bg-transparent text-xs font-medium text-slate-800 focus:outline-none sm:w-auto dark:text-slate-100"
            >
              {MACRO_PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{loading ? 'Se actualizează...' : 'Reîmprospătează'}</span>
          </button>

          <button
            type="button"
            onClick={onAskAiAboutMacro}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Întreabă AI despre macro</span>
          </button>
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {error} (Se afișează seriile de referință salvate local.)
        </div>
      ) : null}

      {/* Status surse instituționale (fără capsule statice) */}
      {macroSnapshot?.sourceStatuses && macroSnapshot.sourceStatuses.length > 0 ? (
        <section
          aria-label="Surse oficiale de date macroeconomice"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          {macroSnapshot.sourceStatuses.map((src) => (
            <div
              key={src.sourceId}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {src.sourceId}
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    src.status === 'live'
                      ? 'text-green-600 dark:text-green-400'
                      : src.status === 'referinta'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {src.status === 'live'
                    ? 'Live'
                    : src.status === 'referinta'
                      ? 'Referință'
                      : 'Indisponibil'}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400" title={src.note}>
                {src.name}
              </p>
              <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                Dată: {formatDateRo(src.lastDate)}
              </p>
            </div>
          ))}
        </section>
      ) : null}

      {/* Secțiunea 1: Starea economiei (clasificare pe reguli transparente + 3 semnale) */}
      <section
        aria-label="Starea economiei și clasificarea ciclului"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-start dark:border-slate-800">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Activity className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="font-semibold uppercase tracking-wide">Starea economiei</span>
              <span aria-hidden="true">·</span>
              <span>Estimare pe reguli transparente (NU predicție)</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className={`font-display text-2xl font-bold ${getPhaseTone(cycleAssessment.phase)}`}>
                {cycleAssessment.phaseLabel}
              </h2>
              <span className="font-mono text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                Scor compozit: {cycleAssessment.compositeScore >= 0 ? '+' : ''}
                {cycleAssessment.compositeScore}/100
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                ({cycleAssessment.confidenceLabel})
              </span>
              <ExplanationTrigger
                termId="economicCycle"
                label="Faza ciclului economic"
                valueText={cycleAssessment.phaseLabel}
                onExplain={onExplain}
              />
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {cycleAssessment.summaryRo}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowRulesAudit((v) => !v)}
            className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {showRulesAudit ? 'Ascunde tabelul de reguli (7)' : 'Vezi exact cele 7 reguli'}
          </button>
        </div>

        {/* Etichetare clară: estimare pe reguli, nu predicție */}
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <p>{cycleAssessment.methodologyNote}</p>
        </div>

        {/* 3 Semnale separate */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {cycleAssessment.signals.map((sig) => (
            <div
              key={sig.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {sig.title}
                  </h3>
                  <ExplanationTrigger
                    termId={
                      sig.id === 'recession_risk'
                        ? 'yieldCurve'
                        : sig.id === 'inflation_pressure'
                          ? 'cpiInflation'
                          : 'creditSpreads'
                    }
                    label={sig.title}
                    valueText={`${sig.levelLabel} (${sig.score}/100)`}
                    onExplain={onExplain}
                  />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className={`text-lg font-bold ${getSeverityTone(sig.severity)}`}>
                    {sig.levelLabel}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {sig.score}/100
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-200 dark:bg-slate-700">
                  <div
                    className={`h-full ${
                      sig.severity === 'ridicat'
                        ? 'bg-red-600 dark:bg-red-500'
                        : sig.severity === 'moderat'
                          ? 'bg-amber-500'
                          : 'bg-green-600 dark:bg-green-500'
                    }`}
                    style={{ width: `${sig.score}%` }}
                  />
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {sig.summaryRo}
                </p>
              </div>
              <ul className="mt-3 space-y-1 border-t border-slate-200/80 pt-2.5 font-mono text-[11px] tabular-nums text-slate-500 dark:border-slate-700/80 dark:text-slate-400">
                {sig.drivers.map((drv, idx) => (
                  <li key={idx}>• {drv}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Audit transparent al celor 7 reguli */}
        {showRulesAudit ? (
          <div className="overflow-x-auto pt-2">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-semibold">Regulă aplicată</th>
                  <th className="px-3 py-2.5 font-semibold">Valoare observată</th>
                  <th className="px-3 py-2.5 font-semibold">Praguri regulă</th>
                  <th className="px-3 py-2.5 font-semibold">Verdict</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Puncte</th>
                  <th className="py-2.5 pl-3 font-semibold">Explicație</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {cycleAssessment.rules.map((rule) => {
                  const linkedInd = indicatorById.get(rule.indicatorId);
                  return (
                    <tr key={rule.id} className="align-top">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-1">
                          <span>{rule.ruleName}</span>
                          {linkedInd ? (
                            <ExplanationTrigger
                              termId={linkedInd.explanationId}
                              label={rule.indicatorLabel}
                              valueText={rule.observedValueText}
                              onExplain={onExplain}
                            />
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {rule.observedValueText}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                        {rule.thresholdText}
                      </td>
                      <td className="px-3 py-2.5 font-semibold">
                        <span
                          className={
                            rule.verdict === 'favorabil'
                              ? 'text-green-600 dark:text-green-400'
                              : rule.verdict === 'neutru'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {rule.verdict === 'favorabil'
                            ? 'Favorabil'
                            : rule.verdict === 'neutru'
                              ? 'Neutru / Atenție'
                              : 'Avertisment'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {rule.pointsImpact >= 0 ? `+${rule.pointsImpact}` : rule.pointsImpact}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-300">
                        {rule.explanationRo}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {/* Secțiunea 2: Indicatori macro + Grafic istoric interactiv */}
      <section aria-label="Indicatori macroeconomici și grafic istoric" className="space-y-4">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Categorii indicatori macro">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === tab.id}
                onClick={() => setCategoryFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <SlidersHorizontal className="mr-1 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {REGION_TABS.map((reg) => (
              <button
                key={reg.id}
                type="button"
                onClick={() => setRegionFilter(reg.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  regionFilter === reg.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {reg.label}
              </button>
            ))}
          </div>
        </div>

        {/* Panou Grafic Istoric (18 luni) pentru indicatorul selectat */}
        {focusedIndicator ? (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            {(() => {
              const values = focusedIndicator.history.map((h) => h.value);
              const chart = buildPolylinePoints(values, 760, 190, 16);
              const delta = focusedIndicator.latestValue - focusedIndicator.previousValue;
              const deltaFormatted = `${delta >= 0 ? '+' : ''}${formatNumber(delta, focusedIndicator.decimals)}`;
              const firstDate = focusedIndicator.history[0]?.date ?? focusedIndicator.publishedAt;
              const lastDate =
                focusedIndicator.history[focusedIndicator.history.length - 1]?.date ??
                focusedIndicator.publishedAt;

              return (
                <div className="space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {focusedIndicator.region}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{focusedIndicator.seriesCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{focusedIndicator.periodLabel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                          {focusedIndicator.nameRo}
                        </h3>
                        <ExplanationTrigger
                          termId={focusedIndicator.explanationId}
                          label={focusedIndicator.nameRo}
                          valueText={formatMacroValue(focusedIndicator)}
                          onExplain={onExplain}
                          size="md"
                        />
                      </div>
                      <p className="max-w-3xl text-xs text-slate-600 dark:text-slate-300">
                        {focusedIndicator.summaryRo}
                      </p>
                    </div>

                    <div className="shrink-0 text-left sm:text-right">
                      <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatMacroValue(focusedIndicator)}
                      </div>
                      <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        Față de perioada ant.:{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {deltaFormatted} {focusedIndicator.unit}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        Sursă: {focusedIndicator.source} · Publicat: {formatDateRo(focusedIndicator.publishedAt)}
                      </div>
                    </div>
                  </div>

                  <div className="w-full overflow-hidden rounded-lg border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <svg
                      viewBox="0 0 760 190"
                      className="h-44 w-full"
                      role="img"
                      aria-label={`Grafic istoric 18 luni pentru ${focusedIndicator.nameRo}`}
                    >
                      <defs>
                        <linearGradient id="macroAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
                          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      {chart.zeroY !== null ? (
                        <line
                          x1="16"
                          y1={chart.zeroY}
                          x2="744"
                          y2={chart.zeroY}
                          stroke="currentColor"
                          className="text-red-400/70"
                          strokeWidth="1.2"
                          strokeDasharray="4 4"
                        />
                      ) : null}
                      {chart.areaPoints ? (
                        <polygon points={chart.areaPoints} fill="url(#macroAreaGrad)" />
                      ) : null}
                      {chart.linePoints ? (
                        <polyline
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={chart.linePoints}
                        />
                      ) : null}
                    </svg>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{formatDateRo(firstDate)}</span>
                      <span>
                        Minim 18L: {formatMacroValue(focusedIndicator, chart.min)} · Maxim 18L:{' '}
                        {formatMacroValue(focusedIndicator, chart.max)}
                      </span>
                      <span>{formatDateRo(lastDate)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : null}

        {/* Grid Carduri Indicatori */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredIndicators.map((ind) => {
            const isSelected = focusedIndicator?.id === ind.id;
            const delta = ind.latestValue - ind.previousValue;
            const spark = buildPolylinePoints(
              ind.history.map((p) => p.value),
              120,
              32,
              3,
            );
            const deltaTone =
              ind.favorableDirection === 'neutral'
                ? 'text-slate-600 dark:text-slate-300'
                : ind.favorableDirection === 'up'
                  ? delta >= 0
                    ? 'text-green-600 dark:text-green-400'
                    : 'text-red-600 dark:text-red-400'
                  : delta <= 0
                    ? 'text-green-600 dark:text-green-400'
                    : 'text-red-600 dark:text-red-400';

            return (
              <div
                key={ind.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedIndicatorId(ind.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedIndicatorId(ind.id);
                  }
                }}
                aria-pressed={isSelected}
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/25'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {ind.region}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ind.sourceId}</span>
                        {ind.isLiveFetched ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-green-600 dark:text-green-400">
                              Live
                            </span>
                          </>
                        ) : null}
                      </div>
                      <h4 className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ind.nameRo}
                      </h4>
                    </div>
                    <ExplanationTrigger
                      termId={ind.explanationId}
                      label={ind.nameRo}
                      valueText={formatMacroValue(ind)}
                      onExplain={onExplain}
                    />
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatMacroValue(ind)}
                      </div>
                      <div className={`mt-0.5 inline-flex items-center gap-1 font-mono text-xs tabular-nums ${deltaTone}`}>
                        {delta >= 0 ? (
                          <TrendingUp className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <TrendingDown className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>
                          {delta >= 0 ? '+' : ''}
                          {formatNumber(delta, ind.decimals)} {ind.unit}
                        </span>
                      </div>
                    </div>

                    <svg viewBox="0 0 120 32" className="h-8 w-24 shrink-0" aria-hidden="true">
                      {spark.zeroY !== null ? (
                        <line
                          x1="3"
                          y1={spark.zeroY}
                          x2="117"
                          y2={spark.zeroY}
                          stroke="currentColor"
                          className="text-red-400/60"
                          strokeWidth="1"
                          strokeDasharray="2 2"
                        />
                      ) : null}
                      {spark.linePoints ? (
                        <polyline
                          fill="none"
                          stroke={isSelected ? '#2563eb' : '#64748b'}
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={spark.linePoints}
                        />
                      ) : null}
                    </svg>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 font-mono text-[10px] tabular-nums text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span className="truncate">{ind.seriesCode}</span>
                  <span className="shrink-0">{formatDateRo(ind.publishedAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Secțiunea 3: Cum e expus portofoliul meu la acest regim? */}
      <section
        aria-label="Expunerea portofoliului la regimul macroeconomic"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Cum e expus portofoliul meu la acest regim?
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {portfolioExposure.overallSummaryRo}
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Regim curent: {cycleAssessment.phaseLabel}
          </span>
        </div>

        {portfolioExposure.hasPositions ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {portfolioExposure.buckets.map((bucket) => (
              <div
                key={bucket.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {bucket.title}
                  </h3>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      bucket.exposureLevel === 'Ridicată'
                        ? 'text-red-600 dark:text-red-400'
                        : bucket.exposureLevel === 'Moderată'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-green-600 dark:text-green-400'
                    }`}
                  >
                    Expunere {bucket.exposureLevel.toLowerCase()}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {bucket.primaryMetricText}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {bucket.summaryRo}
                </p>
                {bucket.affectedTickers.length > 0 ? (
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    Poziții / ponderi relevante: {bucket.affectedTickers.join(', ')}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Adaugă tranzacții în modulul Portofoliu pentru a vedea sensibilitatea portofoliului tău la regimul macroeconomic.
          </div>
        )}
      </section>

      {/* Secțiunea 4: Scenarii „Ce se întâmplă dacă” */}
      <section
        aria-label="Scenarii de stres macroeconomice"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Scenarii „Ce se întâmplă dacă”
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Estimări educaționale de impact pe valoarea portofoliului și pe dividendele anuale estimate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Selectează scenariul macro">
            {scenarios.map((sc) => (
              <button
                key={sc.id}
                type="button"
                role="tab"
                aria-selected={activeScenario?.id === sc.id}
                onClick={() => setActiveScenarioId(sc.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeScenario?.id === sc.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {sc.title}
              </button>
            ))}
          </div>
        </div>

        {activeScenario ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Impact estimat valoare portofoliu
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    activeScenario.estimatedPortfolioDeltaPercent >= 0
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatPercent(activeScenario.estimatedPortfolioDeltaPercent, 2, true)}
                </div>
                <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                  {formatMoneySigned(
                    activeScenario.estimatedPortfolioDeltaDisplay,
                    portfolio.displayCurrency,
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Impact estimat dividende anuale
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    activeScenario.estimatedDividendDeltaPercent >= 0
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatPercent(activeScenario.estimatedDividendDeltaPercent, 2, true)}
                </div>
                <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                  {formatMoneySigned(
                    activeScenario.estimatedDividendDeltaDisplay,
                    portfolio.displayCurrency,
                  )}
                  /an
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {activeScenario.subtitle}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeScenario.explanationRo}
                </p>
              </div>
            </div>

            {activeScenario.realPurchasingPowerNote ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                {activeScenario.realPurchasingPowerNote}
              </div>
            ) : null}

            {activeScenario.positionImpacts.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Companie</th>
                      <th className="px-3 py-2 font-semibold">Sector</th>
                      <th className="px-3 py-2 text-right font-semibold">Pondere</th>
                      <th className="px-3 py-2 text-right font-semibold">Impact valoare</th>
                      <th className="px-3 py-2 text-right font-semibold">Impact dividend</th>
                      <th className="py-2 pl-3 font-semibold">Mecanism explicat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {activeScenario.positionImpacts.map((line) => (
                      <tr key={line.ticker} className="align-top">
                        <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {line.ticker}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                          {line.sector}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatNumber(line.weightPercent, 1)}%
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                            line.estimatedValueDeltaPercent >= 0
                              ? 'text-green-600 dark:text-green-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatPercent(line.estimatedValueDeltaPercent, 1, true)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                            line.estimatedDividendDeltaPercent >= 0
                              ? 'text-green-600 dark:text-green-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatPercent(line.estimatedDividendDeltaPercent, 1, true)}
                        </td>
                        <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-300">
                          {line.reasonRo}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeScenario.disclaimerRo}
            </p>
          </div>
        ) : null}
      </section>

      {/* Secțiunea 5: Calendar Economic */}
      <section
        aria-label="Calendar macroeconomic"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Calendar economic (Decizii dobândă, CPI, PIB, Șomaj)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Următoarele publicări oficiale ale Fed, BCE, BNR, INS și BLS/BEA.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrează calendarul după importanță"
              value={calendarImportance}
              onChange={(e) => setCalendarImportance(e.target.value as CalendarImportanceFilter)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="ALL">Toate nivelurile de importanță</option>
              <option value="ridicata">Importanță ridicată</option>
              <option value="medie">Importanță medie</option>
            </select>
            <select
              aria-label="Filtrează calendarul după regiune"
              value={calendarRegion}
              onChange={(e) => setCalendarRegion(e.target.value as CalendarRegionFilter)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="ALL">Toate regiunile</option>
              <option value="SUA">SUA</option>
              <option value="Zona Euro">Zona Euro</option>
              <option value="România">România</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredCalendar.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-start"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatDateRo(ev.date)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {ev.region}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">{ev.category}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      ev.importance === 'ridicata'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    Importanță {ev.importance === 'ridicata' ? 'ridicată' : 'medie'}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {ev.title}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {ev.whyItMattersRo}
                </p>
              </div>
              <div className="shrink-0 text-left font-mono text-[11px] tabular-nums text-slate-500 sm:text-right dark:text-slate-400">
                <div>Sursă: {ev.source}</div>
                {ev.previousValue ? <div>Anterior: {ev.previousValue}</div> : null}
                {ev.forecastOrFocus ? <div>Focus: {ev.forecastOrFocus}</div> : null}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
