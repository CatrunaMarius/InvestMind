/**
 * Modulul 3: Dividende
 * - Metrici dividend, clasificare (Kings, Aristocrats, Creștere, Randament mare, Capcană)
 * - Scor de siguranță (0-100) și Detectarea riscului de tăiere (payout profit, FCF, datorie, venituri)
 * - Comparație clasificare pentru toate companiile urmărite
 * - Impozit pe dividende configurabil pe țară (reținere la sursă + impozit în România)
 * - Calendar lunar Brut & Net pentru portofoliu cu vizualizare cashflow
 * - Calculator obiectiv de venit pasiv („Vreau X lei/lună din dividende”)
 * - Simulator DRIP pe 5 / 10 / 20 / 30 de ani
 */
import { useMemo, useState } from 'react';
import {
  loadDividendTaxConfig,
  saveDividendTaxConfig,
} from '../../services/storage/localStorageRepo';
import type {
  CompanyProfile,
  ConcentrationThresholds,
  CurrencyCode,
  DividendClassificationId,
  DividendTaxConfig,
  PortfolioAccount,
  PortfolioSummary,
  Transaction,
} from '../../types/finance';
import {
  assessDividendCutRisk,
  buildPortfolioDividendCalendar,
  calculateDividendSafety,
  calculatePassiveIncomeGoal,
  calculatePortfolioDividendNetSummary,
  classifyDividendProfile,
  DEFAULT_DIVIDEND_TAX_CONFIG,
  getEffectiveTaxPercentForCountry,
  getTaxRuleForCountry,
  MONTH_NAMES_RO,
  simulateDrip,
} from '../../utils/dividendCalc';
import {
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { DripComparisonChart } from '../common/Charts';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';
import { PortfolioSwitcherBar } from '../portfolio/PortfolioSwitcherBar';
import { DividendPatternCalendarSection } from './DividendPatternCalendarSection';
import { DividendTrackerProSections } from './DividendTrackerProSections';
import { DividendYieldHeatmapSection } from './DividendYieldHeatmapSection';
import { Next12MonthsDividendProjectionSection } from './Next12MonthsDividendProjectionSection';
import { PortfolioDripSimulatorSection } from './PortfolioDripSimulatorSection';

interface DividendsViewProps {
  company: CompanyProfile | null;
  companies: CompanyProfile[];
  companiesByTicker: Record<string, CompanyProfile>;
  portfolio: PortfolioSummary;
  transactions?: Transaction[];
  portfolios?: PortfolioAccount[];
  activePortfolioId?: string;
  onSelectPortfolio?: (id: string) => void;
  onCreatePortfolio?: (name: string, description?: string) => void;
  onRenamePortfolio?: (id: string, name: string) => void;
  onDeletePortfolio?: (id: string) => void;
  dividendCommissionPercent?: number;
  onChangeDividendCommissionPercent?: (pct: number) => void;
  watchlistTickers?: Set<string>;
  thresholds?: ConcentrationThresholds;
  onQuickAddTransaction?: (tx: Transaction) => void;
  onSelectTicker: (ticker: string) => void;
  taxConfig?: DividendTaxConfig;
  onChangeTaxConfig?: (next: DividendTaxConfig) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

const DRIP_HORIZONS: Array<5 | 10 | 20 | 30> = [5, 10, 20, 30];

type ClassificationFilter = 'all' | 'kings_aristocrats' | DividendClassificationId;

const CLASSIFICATION_FILTERS: Array<{ id: ClassificationFilter; label: string }> = [
  { id: 'all', label: 'Toate' },
  { id: 'kings_aristocrats', label: 'Kings & Aristocrats' },
  { id: 'dividend_growth', label: 'Creștere' },
  { id: 'high_yield', label: 'Randament mare' },
  { id: 'yield_trap', label: 'Capcană randament' },
  { id: 'no_dividend', label: 'Fără dividende' },
];

function getSeverityTextClass(severity: 'scazut' | 'moderat' | 'ridicat' | 'indisponibil'): string {
  switch (severity) {
    case 'scazut':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'moderat':
      return 'text-amber-600 dark:text-amber-400';
    case 'ridicat':
      return 'text-rose-600 dark:text-rose-400';
    default:
      return 'text-slate-400 dark:text-slate-500';
  }
}

function getSeverityLabelRo(severity: 'scazut' | 'moderat' | 'ridicat' | 'indisponibil'): string {
  switch (severity) {
    case 'scazut':
      return 'Risc scăzut';
    case 'moderat':
      return 'Risc moderat';
    case 'ridicat':
      return 'Risc ridicat';
    default:
      return UNAVAILABLE_LABEL;
  }
}

function getClassificationAccentClass(id: DividendClassificationId): string {
  switch (id) {
    case 'dividend_king':
    case 'dividend_aristocrat':
      return 'text-blue-600 dark:text-blue-400';
    case 'dividend_growth':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'high_yield':
      return 'text-amber-600 dark:text-amber-400';
    case 'yield_trap':
      return 'text-rose-600 dark:text-rose-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function DividendsView({
  company,
  companies,
  companiesByTicker,
  portfolio,
  transactions = [],
  portfolios,
  activePortfolioId,
  onSelectPortfolio,
  onCreatePortfolio,
  onRenamePortfolio,
  onDeletePortfolio,
  dividendCommissionPercent = 0,
  onChangeDividendCommissionPercent,
  watchlistTickers = new Set(),
  thresholds,
  onQuickAddTransaction,
  onSelectTicker,
  taxConfig: controlledTaxConfig,
  onChangeTaxConfig,
  onExplain,
}: DividendsViewProps) {
  // Simulator DRIP
  const [dripYears, setDripYears] = useState<5 | 10 | 20 | 30>(20);
  const [initialAmount, setInitialAmount] = useState('10000');
  const [monthlyContrib, setMonthlyContrib] = useState('250');
  const [yieldRate, setYieldRate] = useState('3.5');
  const [divGrowthRate, setDivGrowthRate] = useState('6');
  const [priceGrowthRate, setPriceGrowthRate] = useState('6');

  // Impozite pe dividende configurabile pe țară
  const [localTaxConfig, setLocalTaxConfig] = useState<DividendTaxConfig>(() => loadDividendTaxConfig());
  const taxConfig = controlledTaxConfig ?? localTaxConfig;
  const [calendarDisplayMode, setCalendarDisplayMode] = useState<'net' | 'gross'>('net');

  // Filtru tabel clasificare companii
  const [classFilter, setClassFilter] = useState<ClassificationFilter>('all');

  // Calculator obiectiv venit pasiv
  const [goalMonthlyNet, setGoalMonthlyNet] = useState('2500');
  const [goalCurrency, setGoalCurrency] = useState<CurrencyCode>('RON');
  const [goalAssumedYield, setGoalAssumedYield] = useState('4.5');
  const [goalTaxPercent, setGoalTaxPercent] = useState('10');

  const safety = useMemo(
    () => (company ? calculateDividendSafety(company) : null),
    [company],
  );

  const cutRisk = useMemo(
    () => (company ? assessDividendCutRisk(company) : null),
    [company],
  );

  const classification = useMemo(
    () => (company ? classifyDividendProfile(company) : null),
    [company],
  );

  const companyComparisons = useMemo(() => {
    return companies.map((c) => ({
      company: c,
      classification: classifyDividendProfile(c),
      cutRisk: assessDividendCutRisk(c),
    }));
  }, [companies]);

  const filteredComparisons = useMemo(() => {
    if (classFilter === 'all') return companyComparisons;
    if (classFilter === 'kings_aristocrats') {
      return companyComparisons.filter(
        (item) =>
          item.classification.id === 'dividend_king' ||
          item.classification.id === 'dividend_aristocrat',
      );
    }
    return companyComparisons.filter((item) => item.classification.id === classFilter);
  }, [companyComparisons, classFilter]);

  const editableCountries = useMemo(() => {
    const set = new Set<string>(Object.keys(DEFAULT_DIVIDEND_TAX_CONFIG));
    for (const c of companies) set.add(c.country);
    for (const p of portfolio.positions) set.add(p.country);
    return Array.from(set);
  }, [companies, portfolio.positions]);

  const netSummary = useMemo(
    () =>
      calculatePortfolioDividendNetSummary(
        portfolio.positions,
        companiesByTicker,
        taxConfig,
      ),
    [portfolio.positions, companiesByTicker, taxConfig],
  );

  const calendarEvents = useMemo(
    () =>
      buildPortfolioDividendCalendar(
        portfolio.positions,
        companiesByTicker,
        portfolio.displayCurrency,
        taxConfig,
      ),
    [portfolio.positions, companiesByTicker, portfolio.displayCurrency, taxConfig],
  );

  const monthlyTotals = useMemo(() => {
    return MONTH_NAMES_RO.map((monthName, idx) => {
      const monthNumber = idx + 1;
      const items = calendarEvents.filter((e) => e.monthIndex === monthNumber);
      const grossSum = items.reduce((s, x) => s + x.estimatedAmountDisplay, 0);
      const netSum = items.reduce((s, x) => s + (x.netAmountDisplay ?? x.estimatedAmountDisplay), 0);
      return {
        monthNumber,
        monthName,
        shortName: monthName.slice(0, 3),
        items,
        grossSum,
        netSum,
        activeSum: calendarDisplayMode === 'net' ? netSum : grossSum,
      };
    });
  }, [calendarEvents, calendarDisplayMode]);

  const maxMonthlySum = useMemo(() => {
    const maxVal = Math.max(...monthlyTotals.map((m) => m.activeSum), 0);
    return maxVal > 0 ? maxVal : 1;
  }, [monthlyTotals]);

  const portfolioYieldPercent = useMemo(() => {
    if (portfolio.totalValue <= 0 || portfolio.estimatedAnnualDividend <= 0) return null;
    return (portfolio.estimatedAnnualDividend / portfolio.totalValue) * 100;
  }, [portfolio.totalValue, portfolio.estimatedAnnualDividend]);

  const passiveGoal = useMemo(
    () =>
      calculatePassiveIncomeGoal({
        monthlyNetTarget: Number(goalMonthlyNet) || 0,
        goalCurrency,
        assumedYieldPercent: Number(goalAssumedYield) || 4.5,
        effectiveTaxPercent: Number(goalTaxPercent) || 0,
        currentPortfolioValueDisplay: portfolio.totalValue,
        currentPortfolioCurrency: portfolio.displayCurrency,
        currentAnnualNetDividendDisplay: netSummary.totalNetAnnual,
      }),
    [
      goalMonthlyNet,
      goalCurrency,
      goalAssumedYield,
      goalTaxPercent,
      portfolio.totalValue,
      portfolio.displayCurrency,
      netSummary.totalNetAnnual,
    ],
  );

  const dripRows = useMemo(
    () =>
      simulateDrip({
        initialInvestment: Number(initialAmount) || 0,
        monthlyContribution: Number(monthlyContrib) || 0,
        initialSharePrice: company ? company.currentPrice : 100,
        dividendYieldPercent: Number(yieldRate) || 0,
        dividendGrowthPercent: Number(divGrowthRate) || 0,
        priceAppreciationPercent: Number(priceGrowthRate) || 0,
        years: dripYears,
      }),
    [initialAmount, monthlyContrib, company, yieldRate, divGrowthRate, priceGrowthRate, dripYears],
  );

  const finalDripRow = dripRows[dripRows.length - 1];

  const handleUseCompanyForDrip = () => {
    if (!company || !company.dividend.paysDividend) return;
    if (company.dividend.yieldPercent !== null) {
      setYieldRate(String(company.dividend.yieldPercent));
    }
    if (company.dividend.cagr5Y !== null) {
      setDivGrowthRate(String(company.dividend.cagr5Y));
    }
  };

  const handleUpdateTaxField = (
    country: string,
    field: 'withholdingTaxPercent' | 'romaniaTaxPercent',
    rawValue: string,
  ) => {
    const parsed = Math.min(100, Math.max(0, Number(rawValue) || 0));
    const current = getTaxRuleForCountry(country, taxConfig);
    const updated: DividendTaxConfig = {
      ...taxConfig,
      [country]: {
        ...current,
        country,
        [field]: parsed,
      },
    };
    if (onChangeTaxConfig) {
      onChangeTaxConfig(updated);
    } else {
      setLocalTaxConfig(updated);
      saveDividendTaxConfig(updated);
    }
  };

  const handleResetTaxConfig = () => {
    const defaults: DividendTaxConfig = { ...DEFAULT_DIVIDEND_TAX_CONFIG };
    if (onChangeTaxConfig) {
      onChangeTaxConfig(defaults);
    } else {
      setLocalTaxConfig(defaults);
      saveDividendTaxConfig(defaults);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + selector companie */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Analiza dividendelor, impozite și venit pasiv
          </h1>
          {company ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <SourceAttribution source={company.source} lastUpdated={company.lastUpdated} />
              {classification ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Clasificare:{' '}
                    <strong className={getClassificationAccentClass(classification.id)}>
                      {classification.label}
                    </strong>
                  </span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="dividend-company-select"
            className="text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Companie:
          </label>
          <select
            id="dividend-company-select"
            value={company?.ticker ?? ''}
            onChange={(e) => onSelectTicker(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {companies.map((c) => (
              <option key={c.ticker} value={c.ticker}>
                {c.ticker} — {c.name}
              </option>
            ))}
          </select>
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

      <DividendTrackerProSections
        portfolio={portfolio}
        transactions={transactions}
        companies={companies}
        companiesByTicker={companiesByTicker}
        taxConfig={taxConfig}
        dividendCommissionPercent={dividendCommissionPercent}
        onChangeDividendCommissionPercent={onChangeDividendCommissionPercent}
        watchlistTickers={watchlistTickers}
        thresholds={thresholds}
        goalMonthlyNetTarget={Number(goalMonthlyNet) || 0}
        goalCurrency={goalCurrency}
        goalProgressPercent={passiveGoal.progressPercent}
        currentMonthlyNetInGoalCurrency={passiveGoal.currentMonthlyNetInGoalCurrency}
        onSelectTicker={onSelectTicker}
        onQuickAddTransaction={onQuickAddTransaction}
        onExplain={onExplain}
      />

      <Next12MonthsDividendProjectionSection
        positions={portfolio.positions}
        companiesByTicker={companiesByTicker}
        displayCurrency={portfolio.displayCurrency}
        taxConfig={taxConfig}
        commissionPercent={dividendCommissionPercent}
        onSelectTicker={onSelectTicker}
        onExplain={onExplain}
      />

      <DividendYieldHeatmapSection
        positions={portfolio.positions}
        companiesByTicker={companiesByTicker}
        displayCurrency={portfolio.displayCurrency}
        taxConfig={taxConfig}
        commissionPercent={dividendCommissionPercent}
        onSelectTicker={onSelectTicker}
        onExplain={onExplain}
      />

      <DividendPatternCalendarSection
        positions={portfolio.positions}
        companiesByTicker={companiesByTicker}
        displayCurrency={portfolio.displayCurrency}
        taxConfig={taxConfig}
        commissionPercent={dividendCommissionPercent}
        onSelectTicker={onSelectTicker}
        onExplain={onExplain}
      />

      {/* Date dividende companie + Scor siguranță, urmat de Detectare risc de tăiere */}
      {company && safety && cutRisk && classification ? (
        <>
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
            {/* Coloana stângă: Metrici dividend + Clasificare + Istoric */}
            <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 xl:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Metrici dividend — {company.ticker} ({company.name})
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Țară fiscală:{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-300">{company.country}</span>
                    {' · '}
                    Impozit configurat:{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatPercent(getEffectiveTaxPercentForCountry(company.country, taxConfig), 2)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Randament brut (Yield)</span>
                    <ExplanationTrigger
                      termId="dividendYield"
                      label="Randament dividend"
                      valueText={
                        company.dividend.yieldPercent !== null
                          ? formatPercent(company.dividend.yieldPercent)
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {company.dividend.yieldPercent !== null
                      ? formatPercent(company.dividend.yieldPercent)
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Dividend anual / acț.</span>
                    <ExplanationTrigger
                      termId="annualDividend"
                      label="Dividend anual pe acțiune"
                      valueText={
                        company.dividend.annualDividendPerShare !== null
                          ? formatMoney(company.dividend.annualDividendPerShare, company.currency)
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {company.dividend.annualDividendPerShare !== null
                      ? formatMoney(company.dividend.annualDividendPerShare, company.currency)
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Payout Ratio</span>
                    <ExplanationTrigger
                      termId="payoutRatio"
                      label="Payout Ratio"
                      valueText={
                        company.dividend.payoutRatio !== null
                          ? formatPercent(company.dividend.payoutRatio, 1)
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {company.dividend.payoutRatio !== null
                      ? formatPercent(company.dividend.payoutRatio, 1)
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Creștere anuală (5A)</span>
                    <ExplanationTrigger
                      termId="dividendCagr5Y"
                      label="Creștere anuală a dividendului"
                      valueText={
                        company.dividend.cagr5Y !== null
                          ? formatPercent(company.dividend.cagr5Y, 1)
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {company.dividend.cagr5Y !== null
                      ? formatPercent(company.dividend.cagr5Y, 1)
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Ani consecutivi creștere</span>
                    <ExplanationTrigger
                      termId="consecutiveGrowthYears"
                      label="Ani consecutivi de creștere"
                      valueText={
                        company.dividend.consecutiveGrowthYears !== null
                          ? `${company.dividend.consecutiveGrowthYears} ani`
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {company.dividend.consecutiveGrowthYears !== null
                      ? `${company.dividend.consecutiveGrowthYears} ani`
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Frecvență / FCF Payout</span>
                    <ExplanationTrigger
                      termId="fcfPayoutRatio"
                      label="FCF Payout Ratio"
                      valueText={
                        company.dividend.fcfPayoutRatio !== null
                          ? formatPercent(company.dividend.fcfPayoutRatio, 1)
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <div className="mt-1 text-base font-semibold">
                    {company.dividend.frequency ?? UNAVAILABLE_LABEL}
                  </div>
                </div>
              </div>

              {/* Clasificarea profilului de dividend */}
              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Clasificare profil dividend
                    </span>
                    <div className={`mt-0.5 text-sm font-bold ${getClassificationAccentClass(classification.id)}`}>
                      {classification.label}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Stil: {classification.secondaryStyle}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {classification.reason}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {classification.criteriaMet.map((crit, idx) => (
                    <span key={crit}>
                      {idx > 0 ? <span className="mr-2" aria-hidden="true">·</span> : null}
                      {crit}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-6 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Data ex-dividend următoare: </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatDateRo(company.dividend.nextExDate)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Data plății următoare: </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatDateRo(company.dividend.nextPayDate)}
                  </span>
                </div>
              </div>

              {/* Istoric plăți */}
              <div>
                <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Istoric recent plăți de dividende
                </h3>
                {company.dividend.history.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Istoric indisponibil (compania nu distribuie dividende).
                  </p>
                ) : (
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="py-2 pr-3">Ex-Dividend</th>
                          <th className="px-3 py-2">Dată plată</th>
                          <th className="py-2 pl-3 text-right">Sumă / acțiune</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {company.dividend.history.map((h) => (
                          <tr key={`${h.exDate}-${h.payDate}`}>
                            <td className="py-2 pr-3 font-mono tabular-nums">{formatDateRo(h.exDate)}</td>
                            <td className="px-3 py-2 font-mono tabular-nums">{formatDateRo(h.payDate)}</td>
                            <td className="py-2 pl-3 text-right font-mono font-semibold tabular-nums">
                              {formatMoney(h.amountPerShare, h.currency, 3)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            {/* Coloana dreaptă: Scor de siguranță a dividendului */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Scor de siguranță a dividendului
                    </h2>
                    <ExplanationTrigger
                      termId="dividendSafetyScore"
                      label="Scor de siguranță a dividendului"
                      valueText={
                        safety.available && safety.totalScore !== null
                          ? `${safety.totalScore}/100`
                          : UNAVAILABLE_LABEL
                      }
                      onExplain={onExplain}
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Evaluare transparentă din flux de numerar, profit, îndatorare și istoric.
                  </p>
                </div>
                {safety.available && safety.totalScore !== null ? (
                  <div className="text-right">
                    <div className="font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {safety.totalScore}/100
                    </div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {safety.verdict}
                    </div>
                  </div>
                ) : (
                  <span className="font-mono text-sm text-slate-400">{UNAVAILABLE_LABEL}</span>
                )}
              </div>

              {!safety.available ? (
                <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-5 text-center text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  {safety.verdict}
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {safety.factors.map((factor) => {
                    const statusLabel =
                      factor.status === 'puternic'
                        ? 'Puternic'
                        : factor.status === 'moderat'
                          ? 'Moderat'
                          : factor.status === 'atentie'
                            ? 'Atenție'
                            : UNAVAILABLE_LABEL;
                    const barPct =
                      factor.maxScore > 0 ? Math.round((factor.score / factor.maxScore) * 100) : 0;

                    return (
                      <div
                        key={factor.id}
                        className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {factor.label}
                          </span>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            <span className="text-slate-700 dark:text-slate-300">
                              {factor.valueDisplay}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {statusLabel}
                            </span>
                            {factor.maxScore > 0 ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-blue-600 dark:text-blue-400">
                                  {factor.score}/{factor.maxScore} p
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>
                        {factor.maxScore > 0 ? (
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-all"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        ) : null}
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {factor.explanation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Detectarea riscului de tăiere a dividendului (4 piloni pe lățime completă) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Detectarea riscului de tăiere a dividendului — {company.ticker}
                  </h2>
                  <ExplanationTrigger
                    termId="dividendCutRisk"
                    label="Riscul de tăiere a dividendului"
                    valueText={cutRisk.riskLabel}
                    onExplain={onExplain}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Evaluare automată pe 4 semnale: payout pe profit net, payout pe FCF, îndatorare și tendința veniturilor.
                </p>
              </div>
              <span
                className={`font-mono text-sm font-bold ${
                  cutRisk.riskLevel === 'scazut'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : cutRisk.riskLevel === 'moderat'
                      ? 'text-amber-600 dark:text-amber-400'
                      : cutRisk.riskLevel === 'ridicat'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {cutRisk.riskLabel}
              </span>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {cutRisk.summary}
            </p>

            {cutRisk.available ? (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {cutRisk.signals.map((sig) => (
                  <div
                    key={sig.id}
                    className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {sig.label}
                      </span>
                      <span className={`font-semibold shrink-0 ${getSeverityTextClass(sig.severity)}`}>
                        {getSeverityLabelRo(sig.severity)}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                      {sig.valueDisplay}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {sig.explanation}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      {/* Clasificare companii urmărite (Dividend Kings, Aristocrats, Creștere, Randament mare, Capcană) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Clasificare companii: Kings, Aristocrats, Creștere vs. Randament și Capcane
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Compară profilul de dividende și nivelul de risc de tăiere pentru toate companiile urmărite. Apasă pe un simbol pentru detalii.
            </p>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 self-start dark:bg-slate-800">
            {CLASSIFICATION_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setClassFilter(f.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  classFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3">Simbol</th>
                <th className="px-3 py-2">Companie</th>
                <th className="px-3 py-2">Țară</th>
                <th className="px-3 py-2 text-right">Randament</th>
                <th className="px-3 py-2 text-right">Creștere 5A</th>
                <th className="px-3 py-2 text-right">Ani consec.</th>
                <th className="px-3 py-2">Clasificare</th>
                <th className="py-2 pl-3 text-right">Risc tăiere</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredComparisons.map(({ company: c, classification: cls, cutRisk: risk }) => {
                const isSelected = company?.ticker === c.ticker;
                const riskText =
                  risk.riskLevel === 'scazut'
                    ? 'Scăzut'
                    : risk.riskLevel === 'moderat'
                      ? 'Moderat'
                      : risk.riskLevel === 'ridicat'
                        ? 'Ridicat'
                        : UNAVAILABLE_LABEL;
                const riskColor =
                  risk.riskLevel === 'scazut'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : risk.riskLevel === 'moderat'
                      ? 'text-amber-600 dark:text-amber-400'
                      : risk.riskLevel === 'ridicat'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-400';

                return (
                  <tr
                    key={c.ticker}
                    className={
                      isSelected ? 'bg-blue-50/60 dark:bg-blue-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectTicker(c.ticker)}
                        className="font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {c.ticker}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                      {c.name}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{c.country}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.dividend.yieldPercent !== null
                        ? formatPercent(c.dividend.yieldPercent)
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.dividend.cagr5Y !== null
                        ? formatPercent(c.dividend.cagr5Y, 1)
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.dividend.consecutiveGrowthYears !== null
                        ? `${c.dividend.consecutiveGrowthYears} ani`
                        : UNAVAILABLE_LABEL}
                    </td>
                    <td className={`px-3 py-2.5 font-semibold ${getClassificationAccentClass(cls.id)}`}>
                      {cls.label}
                    </td>
                    <td className={`py-2.5 pl-3 text-right font-semibold ${riskColor}`}>
                      {riskText}
                    </td>
                  </tr>
                );
              })}
              {filteredComparisons.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    Nicio companie nu corespunde filtrului selectat.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Impozit pe dividende configurabil pe țară + Calendar lunar Brut & Net */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Configurare impozite pe țară */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Impozit dividende configurabil pe țară
                </h2>
                <ExplanationTrigger
                  termId="dividendTax"
                  label="Impozit pe dividende"
                  valueText={formatPercent(netSummary.effectiveTaxPercent, 1)}
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Editează reținerea la sursă și impozitul din România pentru a vedea venitul net real.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetTaxConfig}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Resetează
            </button>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2">Țară</th>
                  <th className="px-2 py-2 text-right">Reținere sursă %</th>
                  <th className="px-2 py-2 text-right">Impozit RO %</th>
                  <th className="py-2 pl-2 text-right">Total %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {editableCountries.map((country) => {
                  const rule = getTaxRuleForCountry(country, taxConfig);
                  const totalPct = getEffectiveTaxPercentForCountry(country, taxConfig);
                  return (
                    <tr key={country}>
                      <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-200">
                        {country}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          aria-label={`Reținere sursă ${country}`}
                          value={rule.withholdingTaxPercent}
                          onChange={(e) =>
                            handleUpdateTaxField(country, 'withholdingTaxPercent', e.target.value)
                          }
                          className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          aria-label={`Impozit România ${country}`}
                          value={rule.romaniaTaxPercent}
                          onChange={(e) =>
                            handleUpdateTaxField(country, 'romaniaTaxPercent', e.target.value)
                          }
                          className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      <td className="py-2 pl-2 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatPercent(totalPct, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Impact fiscal per poziție din portofoliu */}
          {netSummary.rows.length > 0 ? (
            <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Impact fiscal anual pe pozițiile tale
              </h3>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1.5 pr-2">Simbol</th>
                      <th className="px-2 py-1.5 text-right">Brut/an</th>
                      <th className="px-2 py-1.5 text-right">Taxă</th>
                      <th className="py-1.5 pl-2 text-right">Net/an</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {netSummary.rows.map((row) => (
                      <tr key={row.ticker}>
                        <td className="py-1.5 pr-2">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {row.ticker}
                          </span>
                          <span className="ml-1.5 text-[11px] text-slate-400">{row.country}</span>
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-600 tabular-nums dark:text-slate-400">
                          {formatMoney(row.grossAnnualDisplay, portfolio.displayCurrency)}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-rose-600 tabular-nums dark:text-rose-400">
                          -{formatMoney(row.taxAmountDisplay, portfolio.displayCurrency)} ({formatNumber(row.taxPercent, 1)}%)
                        </td>
                        <td className="py-1.5 pl-2 text-right font-mono font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                          {formatMoney(row.netAnnualDisplay, portfolio.displayCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>

        {/* Calendar lunar dividende portofoliu (Brut & Net) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start dark:border-slate-800">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Calendar lunar de dividende (Brut &amp; Net)
                </h2>
                <ExplanationTrigger
                  termId="dividendCalendar"
                  label="Calendar lunar de dividende"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Estimare lunară calculată din pozițiile curente și cotele de impozit configurate pe țară.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setCalendarDisplayMode('net')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  calendarDisplayMode === 'net'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Venit Net
              </button>
              <button
                type="button"
                onClick={() => setCalendarDisplayMode('gross')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  calendarDisplayMode === 'gross'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Venit Brut
              </button>
            </div>
          </div>

          {/* Sumar anual Brut / Impozit / Net */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Venit net anual estimat</span>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatMoney(netSummary.totalNetAnnual, portfolio.displayCurrency)}
              </div>
              <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {formatMoney(netSummary.totalNetAnnual / 12, portfolio.displayCurrency)} / lună
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Venit brut anual</span>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(netSummary.totalGrossAnnual, portfolio.displayCurrency)}
              </div>
              <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {formatMoney(netSummary.totalGrossAnnual / 12, portfolio.displayCurrency)} / lună
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Impozit estimat ({formatPercent(netSummary.effectiveTaxPercent, 1)})</span>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                -{formatMoney(netSummary.totalTaxAnnual, portfolio.displayCurrency)}
              </div>
              <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                reținere sursă + RO
              </div>
            </div>
          </div>

          {calendarEvents.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Nu există încă poziții plătitoare de dividende în portofoliu.
            </p>
          ) : (
            <>
              {/* Mini diagramă lunară cashflow */}
              <div className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Distribuție lunară ({calendarDisplayMode === 'net' ? 'Net după impozit' : 'Brut'})
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    Vârf lunar: {formatMoney(maxMonthlySum, portfolio.displayCurrency)}
                  </span>
                </div>
                <div className="grid h-24 grid-cols-12 items-end gap-1.5 pt-2">
                  {monthlyTotals.map((m) => {
                    const heightPct = m.activeSum > 0 ? Math.max(8, Math.round((m.activeSum / maxMonthlySum) * 100)) : 3;
                    return (
                      <div key={m.monthNumber} className="flex h-full flex-col items-center justify-end gap-1">
                        <div className="flex w-full flex-1 items-end justify-center">
                          <div
                            title={`${m.monthName}: ${formatMoney(m.activeSum, portfolio.displayCurrency)}`}
                            className={`w-full max-w-[20px] rounded-t transition-all ${
                              m.activeSum > 0
                                ? calendarDisplayMode === 'net'
                                  ? 'bg-emerald-500 dark:bg-emerald-500'
                                  : 'bg-blue-600 dark:bg-blue-500'
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {m.shortName}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Grilă 12 luni */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {monthlyTotals.map((m) => (
                  <div
                    key={m.monthName}
                    className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {m.monthName}
                      </span>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {formatMoney(m.activeSum, portfolio.displayCurrency)}
                        </div>
                        {m.grossSum > 0 ? (
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">
                            {calendarDisplayMode === 'net'
                              ? `Brut: ${formatMoney(m.grossSum, portfolio.displayCurrency)}`
                              : `Net: ${formatMoney(m.netSum, portfolio.displayCurrency)}`}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {m.items.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-slate-500">Fără plăți estimate</p>
                      ) : (
                        m.items.map((ev) => {
                          const val =
                            calendarDisplayMode === 'net'
                              ? (ev.netAmountDisplay ?? ev.estimatedAmountDisplay)
                              : ev.estimatedAmountDisplay;
                          return (
                            <div
                              key={`${m.monthNumber}-${ev.ticker}`}
                              className="flex items-center justify-between text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => onSelectTicker(ev.ticker)}
                                className="font-mono font-medium text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                              >
                                {ev.ticker}
                              </button>
                              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                {formatMoney(val, portfolio.displayCurrency)}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Calculator Obiectiv de venit pasiv */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Obiectiv de venit pasiv din dividende
              </h2>
              <ExplanationTrigger
                termId="passiveIncomeGoal"
                label="Obiectiv de venit pasiv"
                valueText={formatMoney(passiveGoal.requiredCapital, goalCurrency, 0)}
                onExplain={onExplain}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stabilește cât venit lunar net dorești („vreau X lei/lună din dividende”) și află capitalul și randamentul mediu necesare.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {portfolioYieldPercent !== null ? (
              <button
                type="button"
                onClick={() => setGoalAssumedYield(portfolioYieldPercent.toFixed(2))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Preia randamentul ({formatPercent(portfolioYieldPercent, 2)})
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setGoalTaxPercent(netSummary.effectiveTaxPercent.toFixed(1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Preia impozitul efectiv ({formatPercent(netSummary.effectiveTaxPercent, 1)})
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Inputuri obiectiv */}
          <div className="grid grid-cols-2 gap-3 lg:col-span-4 lg:grid-cols-1">
            <div>
              <label
                htmlFor="passive-target-monthly"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Venit pasiv lunar net dorit ({goalCurrency})
              </label>
              <input
                id="passive-target-monthly"
                type="number"
                min="0"
                step="100"
                value={goalMonthlyNet}
                onChange={(e) => setGoalMonthlyNet(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label
                htmlFor="passive-currency"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Moneda obiectivului
              </label>
              <select
                id="passive-currency"
                value={goalCurrency}
                onChange={(e) => setGoalCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="RON">RON (Lei)</option>
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="passive-yield"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Randament mediu anual brut asumat (%)
              </label>
              <input
                id="passive-yield"
                type="number"
                min="0.5"
                max="20"
                step="0.1"
                value={goalAssumedYield}
                onChange={(e) => setGoalAssumedYield(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label
                htmlFor="passive-tax"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Cotă medie de impozit estimată (%)
              </label>
              <input
                id="passive-tax"
                type="number"
                min="0"
                max="80"
                step="0.5"
                value={goalTaxPercent}
                onChange={(e) => setGoalTaxPercent(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          {/* Rezultate și scenarii */}
          <div className="space-y-4 lg:col-span-8">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Capital total necesar (la {formatNumber(Number(goalAssumedYield) || 0, 2)}%)
                </span>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {formatMoney(passiveGoal.requiredCapital, goalCurrency, 0)}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Brut/an necesar: {formatMoney(passiveGoal.annualGrossTarget, goalCurrency, 0)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Progres din portofoliul actual
                </span>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatPercent(passiveGoal.progressPercent, 1)}
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, passiveGoal.progressPercent))}%` }}
                  />
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Acum: {formatMoney(passiveGoal.currentMonthlyNetInGoalCurrency, goalCurrency)} / lună net
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Randament necesar pe capitalul actual
                </span>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {passiveGoal.requiredYieldOnCurrentCapital !== null
                    ? formatPercent(passiveGoal.requiredYieldOnCurrentCapital, 2)
                    : UNAVAILABLE_LABEL}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Diferență capital: {formatMoney(passiveGoal.additionalCapitalNeeded, goalCurrency, 0)}
                </div>
              </div>
            </div>

            {/* Tabel scenarii de randament */}
            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Scenarii de capital necesar în funcție de randamentul mediu brut
              </h3>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1.5 pr-3">Randament mediu brut</th>
                      <th className="px-3 py-1.5 text-right">Capital necesar</th>
                      <th className="py-1.5 pl-3 text-right">Capital suplimentar necesar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {passiveGoal.scenarios.map((sc) => {
                      const extra = Math.max(0, sc.requiredCapital - passiveGoal.currentPortfolioInGoalCurrency);
                      return (
                        <tr key={sc.yieldPercent}>
                          <td className="py-1.5 pr-3 font-mono font-semibold tabular-nums">
                            {formatPercent(sc.yieldPercent, 1)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatMoney(sc.requiredCapital, goalCurrency, 0)}
                          </td>
                          <td className="py-1.5 pl-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {formatMoney(extra, goalCurrency, 0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PortfolioDripSimulatorSection
        positions={portfolio.positions}
        companiesByTicker={companiesByTicker}
        displayCurrency={portfolio.displayCurrency}
        taxConfig={taxConfig}
        commissionPercent={dividendCommissionPercent}
        onSelectTicker={onSelectTicker}
        onExplain={onExplain}
      />

      {/* Simulator DRIP personalizat */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Simulator de reinvestire a dividendelor (DRIP)
              </h2>
              <ExplanationTrigger
                termId="drip"
                label="Reinvestire automată a dividendelor (DRIP)"
                valueText={
                  finalDripRow
                    ? formatMoney(finalDripRow.withDripValue, portfolio.displayCurrency, 0)
                    : undefined
                }
                onExplain={onExplain}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Simulare educativă a efectului dobânzii compuse pe termen lung (fără taxe/inflație).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {company && company.dividend.paysDividend ? (
              <button
                type="button"
                onClick={handleUseCompanyForDrip}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Preia datele {company.ticker}
              </button>
            ) : null}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {DRIP_HORIZONS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setDripYears(yr)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    dripYears === yr
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {yr} ani
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
            <div>
              <label htmlFor="drip-initial" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Sumă inițială ({portfolio.displayCurrency})
              </label>
              <input
                id="drip-initial"
                type="number"
                min="0"
                value={initialAmount}
                onChange={(e) => setInitialAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="drip-monthly" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Contribuție lunară ({portfolio.displayCurrency})
              </label>
              <input
                id="drip-monthly"
                type="number"
                min="0"
                value={monthlyContrib}
                onChange={(e) => setMonthlyContrib(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="drip-yield" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Randament dividend inițial (%)
              </label>
              <input
                id="drip-yield"
                type="number"
                step="0.1"
                min="0"
                value={yieldRate}
                onChange={(e) => setYieldRate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="drip-div-growth" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Creștere anuală dividend (%)
              </label>
              <input
                id="drip-div-growth"
                type="number"
                step="0.1"
                value={divGrowthRate}
                onChange={(e) => setDivGrowthRate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="drip-price-growth" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Apreciere anuală preț (%)
              </label>
              <input
                id="drip-price-growth"
                type="number"
                step="0.1"
                value={priceGrowthRate}
                onChange={(e) => setPriceGrowthRate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-8">
            <DripComparisonChart rows={dripRows} currency={portfolio.displayCurrency} />

            {finalDripRow ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Valoare după {dripYears} ani (cu DRIP)
                  </span>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-blue-600 dark:text-blue-400">
                    {formatMoney(finalDripRow.withDripValue, portfolio.displayCurrency, 0)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Fără reinvestire (DRIP oprit)
                  </span>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-800 dark:text-slate-200">
                    {formatMoney(finalDripRow.withoutDripValue, portfolio.displayCurrency, 0)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Dividend anual în anul {dripYears}
                  </span>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(finalDripRow.annualDividendWithDrip, portfolio.displayCurrency, 0)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    Total contribuit: {formatMoney(finalDripRow.totalContributed, portfolio.displayCurrency, 0)}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
