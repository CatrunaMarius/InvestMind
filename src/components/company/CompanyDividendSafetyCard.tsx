/**
 * Card de Scor Siguranță a Dividendului pentru CompanyView:
 * Evaluează sustenabilitatea dividendului folosind Payout Ratio din profit,
 * acoperirea din Free Cash Flow (FCF Payout & multiplu de acoperire),
 * îndatorarea (Debt-to-Equity) și istoricul de creștere.
 */
import { useMemo } from 'react';
import { ArrowRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { CompanyProfile } from '../../types/finance';
import {
  assessDividendCutRisk,
  calculateDividendSafety,
} from '../../utils/dividendCalc';
import {
  formatDateRo,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface CompanyDividendSafetyCardProps {
  company: CompanyProfile;
  onOpenDividends: () => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

function getScoreBadgeClasses(score: number | null, paysDividend: boolean): string {
  if (!paysDividend || score === null) {
    return 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300';
  }
  if (score >= 80) {
    return 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
  if (score >= 60) {
    return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700/70 dark:bg-rose-950/50 dark:text-rose-300';
}

function getFactorBarClass(status: 'puternic' | 'moderat' | 'atentie' | 'indisponibil'): string {
  switch (status) {
    case 'puternic':
      return 'bg-emerald-500 dark:bg-emerald-400';
    case 'moderat':
      return 'bg-amber-500 dark:bg-amber-400';
    case 'atentie':
      return 'bg-rose-500 dark:bg-rose-400';
    default:
      return 'bg-slate-300 dark:bg-slate-700';
  }
}

export function CompanyDividendSafetyCard({
  company,
  onOpenDividends,
  onExplain,
}: CompanyDividendSafetyCardProps) {
  const safety = useMemo(() => calculateDividendSafety(company), [company]);
  const cutRisk = useMemo(() => assessDividendCutRisk(company), [company]);

  const fcfCoverageMultiple = useMemo(() => {
    const fcfPayout = company.dividend.fcfPayoutRatio;
    if (fcfPayout === null || fcfPayout <= 0) return null;
    return 100 / fcfPayout;
  }, [company.dividend.fcfPayoutRatio]);

  const payoutStatusLabel = useMemo(() => {
    const pr = company.dividend.payoutRatio;
    if (pr === null) return UNAVAILABLE_LABEL;
    if (pr <= 55) return 'Conservator (≤ 55%)';
    if (pr <= 78) return 'Moderat (55%–78%)';
    return 'Ridicat (> 78%)';
  }, [company.dividend.payoutRatio]);

  const fcfStatusLabel = useMemo(() => {
    const fp = company.dividend.fcfPayoutRatio;
    if (fp === null) return 'Indisponibil (ex. sector bancar)';
    if (fp <= 60) return `Acoperire ${formatNumber(100 / fp, 1)}x din FCF`;
    if (fp <= 85) return `Acoperire ${formatNumber(100 / fp, 1)}x (moderată)`;
    return 'Acoperire FCF tensionată';
  }, [company.dividend.fcfPayoutRatio]);

  const debtStatusLabel = useMemo(() => {
    const de = company.fundamentals.debtToEquity;
    if (de === null) return 'Neaplicabil sectorului';
    if (de <= 0.6) return 'Îndatorare redusă (≤ 0,6x)';
    if (de <= 1.3) return 'Îndatorare moderată';
    return 'Îndatorare ridicată (> 1,3x)';
  }, [company.fundamentals.debtToEquity]);

  return (
    <section
      aria-label={`Scor siguranță dividend pentru ${company.ticker}`}
      data-testid="company-dividend-safety-card"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Antet card */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            {safety.available && safety.totalScore !== null && safety.totalScore >= 75 ? (
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <ShieldAlert
                className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            )}
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Scor de siguranță a dividendului — {company.ticker}
            </h2>
            <ExplanationTrigger
              termId="dividendSafety"
              label="Scor de siguranță a dividendului"
              valueText={
                safety.available && safety.totalScore !== null
                  ? `${safety.totalScore}/100 (${safety.verdict})`
                  : UNAVAILABLE_LABEL
              }
              onExplain={onExplain}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {company.dividend.paysDividend
              ? `Plată ${company.dividend.frequency?.toLowerCase() ?? 'periodică'} · Următoarea dată ex-dividend: ${formatDateRo(company.dividend.nextExDate)}`
              : 'Compania nu distribuie dividende în prezent; profitul este păstrat pentru creștere sau acumulare.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            data-testid="company-dividend-safety-score"
            className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2 ${getScoreBadgeClasses(
              safety.totalScore,
              safety.available,
            )}`}
          >
            <span className="font-mono text-2xl font-bold tabular-nums">
              {safety.available && safety.totalScore !== null ? `${safety.totalScore}/100` : '—'}
            </span>
            <div className="text-left text-xs leading-tight">
              <div className="font-semibold">
                {safety.available ? safety.verdict : 'Fără dividend'}
              </div>
              {safety.available ? (
                <div className="opacity-85">Risc tăiere: {cutRisk.riskLabel}</div>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenDividends}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-blue-600 transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-blue-950/40"
          >
            <span>Analiză dividende &amp; DRIP</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Cei 4 piloni cheie (Payout, FCF coverage, Debt/Equity, Yield & Streak) */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Earnings Payout Ratio */}
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Payout Ratio (Profit)
            </span>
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
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {company.dividend.payoutRatio !== null
              ? formatPercent(company.dividend.payoutRatio, 1)
              : UNAVAILABLE_LABEL}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {company.dividend.paysDividend ? payoutStatusLabel : 'Fără distribuție cash'}
          </div>
        </div>

        {/* 2. Acoperire din Free Cash Flow */}
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Acoperire FCF (Payout FCF)
            </span>
            <ExplanationTrigger
              termId="freeCashFlow"
              label="Acoperire dividend din Free Cash Flow"
              valueText={
                company.dividend.fcfPayoutRatio !== null
                  ? `${formatPercent(company.dividend.fcfPayoutRatio, 1)} (${
                      fcfCoverageMultiple !== null ? `${formatNumber(fcfCoverageMultiple, 1)}x` : UNAVAILABLE_LABEL
                    })`
                  : UNAVAILABLE_LABEL
              }
              onExplain={onExplain}
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {company.dividend.fcfPayoutRatio !== null
                ? formatPercent(company.dividend.fcfPayoutRatio, 1)
                : UNAVAILABLE_LABEL}
            </span>
            {fcfCoverageMultiple !== null ? (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                ({formatNumber(fcfCoverageMultiple, 1)}x)
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {company.dividend.paysDividend ? fcfStatusLabel : 'Profit reinvestit intern'}
          </div>
        </div>

        {/* 3. Debt-to-Equity */}
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Datorii / Capitaluri (D/E)
            </span>
            <ExplanationTrigger
              termId="debtToEquity"
              label="Debt-to-Equity"
              valueText={
                company.fundamentals.debtToEquity !== null
                  ? `${formatNumber(company.fundamentals.debtToEquity, 2)}x`
                  : UNAVAILABLE_LABEL
              }
              onExplain={onExplain}
            />
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {company.fundamentals.debtToEquity !== null
              ? `${formatNumber(company.fundamentals.debtToEquity, 2)}x`
              : UNAVAILABLE_LABEL}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {debtStatusLabel}
          </div>
        </div>

        {/* 4. Randament & Creștere */}
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Randament &amp; Consecvență
            </span>
            <ExplanationTrigger
              termId="dividendYield"
              label="Randament și creștere dividend"
              valueText={
                company.dividend.yieldPercent !== null
                  ? formatPercent(company.dividend.yieldPercent, 2)
                  : '0,00%'
              }
              onExplain={onExplain}
            />
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {company.dividend.paysDividend && company.dividend.yieldPercent !== null
              ? formatPercent(company.dividend.yieldPercent, 2)
              : '0,00%'}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {company.dividend.paysDividend
              ? `${company.dividend.consecutiveGrowthYears ?? 0} ani creștere · CAGR 5A: ${
                  company.dividend.cagr5Y !== null
                    ? formatPercent(company.dividend.cagr5Y, 1)
                    : UNAVAILABLE_LABEL
                }`
              : 'Strategie de acumulare'}
          </div>
        </div>
      </div>

      {/* Defalcare scor pe factori */}
      {safety.available && safety.factors.length > 0 ? (
        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-4 md:grid-cols-2 lg:grid-cols-5 dark:border-slate-800">
          {safety.factors.map((factor) => {
            const pct =
              factor.maxScore > 0
                ? Math.min(100, Math.round((factor.score / factor.maxScore) * 100))
                : 0;
            return (
              <div
                key={factor.id}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/30"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {factor.label}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {factor.valueDisplay}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {factor.maxScore > 0 ? `${factor.score}/${factor.maxScore} pt` : UNAVAILABLE_LABEL}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-xs transition-all ${getFactorBarClass(factor.status)}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {safety.available && cutRisk.summary ? (
        <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          <strong className="text-slate-800 dark:text-slate-200">Evaluare risc de tăiere:</strong>{' '}
          {cutRisk.summary}
        </p>
      ) : null}
    </section>
  );
}
