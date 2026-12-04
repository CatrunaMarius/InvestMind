/**
 * Panou „Note pe factori & Dividende” (stil Seeking Alpha) cu metodologie transparentă:
 * - Nota compozită + cei 5 factori (Evaluare, Creștere, Profitabilitate, Momentum, Revizuiri)
 * - Tabel expandabil/vizibil cu valorile exacte ale companiei vs. media sectorului, ponderea și scorul
 * - Cele 4 note pentru dividende (Siguranță, Creștere, Randament, Consecvență)
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import type {
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  DividendGradesAssessment,
  FactorGradesAssessment,
  LetterGrade,
} from '../../types/finance';
import { formatNumber, UNAVAILABLE_LABEL } from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';

interface CompanyFactorGradesProps {
  company: CompanyProfile;
  supplement?: CompanySeekingAlphaSupplement | null;
  factorGrades: FactorGradesAssessment;
  dividendGrades: DividendGradesAssessment;
  onExplain?: (termId: string, valueText?: string) => void;
}

function getGradeColorClass(grade: LetterGrade): string {
  if (grade === 'indisponibil') {
    return 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400';
  }
  if (grade.startsWith('A')) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (grade.startsWith('B')) {
    return 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300';
  }
  if (grade.startsWith('C')) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300';
}

export function CompanyFactorGrades({
  company,
  factorGrades,
  dividendGrades,
  onExplain,
}: CompanyFactorGradesProps) {
  const [expandedFactorId, setExpandedFactorId] = useState<string | null>('valuation');

  return (
    <div className="space-y-6">
      {/* 1. Note pe factori vs sector */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Note cantitative pe factori vs. sector ({factorGrades.sector})
              </h2>
              <ExplanationTrigger
                termId="factorEvaluationMethodology"
                label="Metodologie note pe factori"
                valueText={`${factorGrades.overallGrade} (${factorGrades.overallScore ?? UNAVAILABLE_LABEL}/100)`}
                onExplain={onExplain}
                size="md"
              />
            </div>
            <SourceAttribution source={factorGrades.source} lastUpdated={factorGrades.lastUpdated} />
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Notă compozită</div>
              <div className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                {factorGrades.overallScore !== null
                  ? `Scor ${formatNumber(factorGrades.overallScore, 0)} / 100`
                  : UNAVAILABLE_LABEL}
              </div>
            </div>
            <div
              className={`flex h-11 min-w-[52px] items-center justify-center rounded-md border px-2.5 font-mono text-lg font-bold tabular-nums ${getGradeColorClass(
                factorGrades.overallGrade,
              )}`}
            >
              {factorGrades.overallGrade === 'indisponibil' ? 'N/A' : factorGrades.overallGrade}
            </div>
          </div>
        </div>

        {/* Notă de metodologie vizibilă */}
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-slate-900 dark:text-slate-100">Metodologie vizibilă:</strong>{' '}
            {factorGrades.methodologyNote}
          </p>
        </div>

        {/* Grid sumar 5 factori */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {factorGrades.factors.map((factor) => {
            const isExpanded = expandedFactorId === factor.id;
            return (
              <div
                key={factor.id}
                className={`flex flex-col justify-between rounded-lg border p-3.5 transition-colors ${
                  isExpanded
                    ? 'border-blue-500 bg-blue-50/40 dark:border-blue-500/70 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {factor.label}
                        </span>
                        <ExplanationTrigger
                          termId={factor.explanationId}
                          label={factor.label}
                          valueText={
                            factor.score !== null
                              ? `${factor.grade} (${factor.score}/100)`
                              : UNAVAILABLE_LABEL
                          }
                          onExplain={onExplain}
                        />
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        Pondere: {factor.weightPercent}%
                      </div>
                    </div>
                    <span
                      className={`inline-flex h-8 min-w-[38px] shrink-0 items-center justify-center rounded-md border px-2 font-mono text-sm font-bold tabular-nums ${getGradeColorClass(
                        factor.grade,
                      )}`}
                    >
                      {factor.grade === 'indisponibil' ? UNAVAILABLE_LABEL : factor.grade}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {factor.summaryRo}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-slate-800">
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {factor.score !== null ? `${factor.score}/100` : UNAVAILABLE_LABEL}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedFactorId((prev) => (prev === factor.id ? null : factor.id))
                    }
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                  >
                    <span>{isExpanded ? 'Ascunde calculul' : 'Detalii calcul'}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tabel detaliat pentru factorul selectat */}
        {expandedFactorId ? (
          (() => {
            const activeFactor = factorGrades.factors.find((f) => f.id === expandedFactorId);
            if (!activeFactor) return null;
            return (
              <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Descompunere cantitativă: {activeFactor.label} (pondere {activeFactor.weightPercent}% din nota compozită)
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    Notă factor: {activeFactor.grade}
                  </span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-4 py-2.5 font-medium">Indicator</th>
                      <th className="px-3 py-2.5 text-right font-medium">Pondere</th>
                      <th className="px-3 py-2.5 text-right font-medium">{company.ticker}</th>
                      <th className="px-3 py-2.5 text-right font-medium">Medie sector</th>
                      <th className="px-3 py-2.5 text-right font-medium">Scor</th>
                      <th className="px-3 py-2.5 text-center font-medium">Notă</th>
                      <th className="px-4 py-2.5 font-medium">Explicație</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {activeFactor.metrics.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.label}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.weightPercent}%
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {row.companyValueText}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {row.sectorAverageText}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.score !== null ? `${row.score}/100` : UNAVAILABLE_LABEL}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex min-w-[34px] items-center justify-center rounded border px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${getGradeColorClass(
                              row.grade,
                            )}`}
                          >
                            {row.grade}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{row.noteRo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()
        ) : null}
      </section>

      {/* 2. Note pentru dividende */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Note pentru dividende — {company.ticker}
              </h2>
              <ExplanationTrigger
                termId="dividendGrades"
                label="Note pentru dividende"
                valueText={
                  dividendGrades.available
                    ? `${dividendGrades.overallGrade} (${dividendGrades.overallScore ?? UNAVAILABLE_LABEL}/100)`
                    : UNAVAILABLE_LABEL
                }
                onExplain={onExplain}
                size="md"
              />
            </div>
            <SourceAttribution source={dividendGrades.source} lastUpdated={dividendGrades.lastUpdated} />
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-800/40">
            <span className="text-xs text-slate-500 dark:text-slate-400">Notă dividend</span>
            <span
              className={`inline-flex h-9 min-w-[44px] items-center justify-center rounded-md border px-2 font-mono text-base font-bold tabular-nums ${getGradeColorClass(
                dividendGrades.overallGrade,
              )}`}
            >
              {dividendGrades.available ? dividendGrades.overallGrade : UNAVAILABLE_LABEL}
            </span>
          </div>
        </div>

        {!dividendGrades.available ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">{UNAVAILABLE_LABEL}</strong> —{' '}
            {company.ticker} nu distribuie dividende în numerar (profitul sau fluxul de numerar este reinvestit intern ori acumulat în activ).
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {dividendGrades.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-lg border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </span>
                      <ExplanationTrigger
                        termId={item.explanationId}
                        label={item.label}
                        valueText={item.metricSummary}
                        onExplain={onExplain}
                      />
                    </div>
                    <span
                      className={`inline-flex h-7 min-w-[34px] shrink-0 items-center justify-center rounded border px-1.5 font-mono text-xs font-bold tabular-nums ${getGradeColorClass(
                        item.grade,
                      )}`}
                    >
                      {item.grade}
                    </span>
                  </div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {item.metricSummary}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {item.sectorComparisonText}
                  </div>
                </div>
                <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  {item.noteRo}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
