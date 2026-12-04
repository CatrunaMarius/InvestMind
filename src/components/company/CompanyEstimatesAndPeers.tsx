/**
 * Panou „Estimări analiști, Surprize EPS, Calendar raportări & Companii similare (Peers)”.
 * Marchează explicit „indisponibil” acolo unde consensul nu se aplică (ex: ETF-uri).
 */
import { CalendarClock, Users } from 'lucide-react';
import type {
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  LetterGrade,
} from '../../types/finance';
import type { PeerComparisonRow } from '../../utils/companyAnalysisCalc';
import {
  formatBillions,
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';

interface CompanyEstimatesAndPeersProps {
  company: CompanyProfile;
  supplement?: CompanySeekingAlphaSupplement | null;
  peers: PeerComparisonRow[];
  onSelectTicker: (ticker: string) => void;
  onExplain?: (termId: string, valueText?: string) => void;
}

function gradeBadgeClass(grade: LetterGrade): string {
  if (grade === 'indisponibil') {
    return 'text-slate-400 dark:text-slate-500';
  }
  if (grade.startsWith('A')) return 'text-emerald-700 dark:text-emerald-400';
  if (grade.startsWith('B')) return 'text-blue-700 dark:text-blue-400';
  if (grade.startsWith('C')) return 'text-amber-700 dark:text-amber-400';
  return 'text-red-700 dark:text-red-400';
}

export function CompanyEstimatesAndPeers({
  company,
  supplement,
  peers,
  onSelectTicker,
  onExplain,
}: CompanyEstimatesAndPeersProps) {
  const estimates = supplement?.consensusEstimates ?? [];
  const surprises = supplement?.earningsSurprises ?? [];
  const calNote = supplement?.earningsCalendarNote ?? null;
  const source = supplement?.source ?? company.source;
  const lastUpdated = supplement?.lastUpdated ?? company.lastUpdated;

  return (
    <div className="space-y-6">
      {/* 1. Calendar raportări & Așteptări */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Calendar raportări și așteptările pieței — {company.ticker}
                </h2>
                <ExplanationTrigger
                  termId="epsSurprise"
                  label="Estimări EPS și surprize la raportare"
                  onExplain={onExplain}
                />
              </div>
              <SourceAttribution source={source} lastUpdated={lastUpdated} />
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40">
            <span className="text-slate-500 dark:text-slate-400">Următoarea raportare: </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {company.nextEarningsDate ? formatDateRo(company.nextEarningsDate) : UNAVAILABLE_LABEL}
            </span>
          </div>
        </div>

        {!calNote && estimates.length === 0 ? (
          <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">{UNAVAILABLE_LABEL}</strong> —{' '}
            {company.assetType === 'ETF'
              ? 'Fondurile ETF nu raportează câștiguri trimestriale consolidate și nu au estimări consens EPS ale analiștilor.'
              : 'Nu există estimări consens publicate pentru următoarea raportare.'}
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            {calNote ? (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">EPS consens așteptat</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {calNote.expectedEps !== null
                      ? `${formatNumber(calNote.expectedEps, 2)} ${company.currency}`
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Venituri estimate</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {calNote.expectedRevenueBillions !== null
                      ? `${formatNumber(calNote.expectedRevenueBillions, 2)} mld. ${company.currency}`
                      : UNAVAILABLE_LABEL}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Ce urmărește piața</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    {calNote.whisperFocusRo}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Estimări analiști pe perioade */}
            {estimates.length > 0 ? (
              <div className="overflow-x-auto">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Estimări consens EPS și venituri
                </h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Perioadă</th>
                      <th className="px-3 py-2 text-right font-medium">EPS consens</th>
                      <th className="px-3 py-2 text-right font-medium">Interval EPS (Min–Max)</th>
                      <th className="px-3 py-2 text-right font-medium">EPS YoY</th>
                      <th className="px-3 py-2 text-right font-medium">Venituri estimate</th>
                      <th className="px-3 py-2 text-right font-medium">Venituri YoY</th>
                      <th className="py-2 pl-3 text-right font-medium">Analiști</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {estimates.map((row) => (
                      <tr key={row.periodLabel}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          {row.periodLabel}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {row.epsEstimate !== null
                            ? `${formatNumber(row.epsEstimate, 2)} ${company.currency}`
                            : UNAVAILABLE_LABEL}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {row.epsLow !== null && row.epsHigh !== null
                            ? `${formatNumber(row.epsLow, 2)} – ${formatNumber(row.epsHigh, 2)}`
                            : UNAVAILABLE_LABEL}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                            (row.epsYoYPercent ?? 0) >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {row.epsYoYPercent !== null
                            ? formatPercent(row.epsYoYPercent, 1, true)
                            : UNAVAILABLE_LABEL}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.revenueEstimateBillions !== null
                            ? `${formatNumber(row.revenueEstimateBillions, 2)} mld.`
                            : UNAVAILABLE_LABEL}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.revenueYoYPercent !== null
                            ? formatPercent(row.revenueYoYPercent, 1, true)
                            : UNAVAILABLE_LABEL}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.analystsCount ?? UNAVAILABLE_LABEL}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {/* Istoric surprize */}
            <div className="overflow-x-auto">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Istoric surprize la raportările trimestriale (Estimat vs. Realizat)
              </h3>
              {surprises.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Istoricul trimestrial al surprizelor EPS este {UNAVAILABLE_LABEL}.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Trimestru</th>
                      <th className="px-3 py-2 font-medium">Data</th>
                      <th className="px-3 py-2 text-right font-medium">EPS estimat</th>
                      <th className="px-3 py-2 text-right font-medium">EPS realizat</th>
                      <th className="px-3 py-2 text-right font-medium">Surpriză EPS</th>
                      <th className="px-3 py-2 text-right font-medium">Venituri est. / real.</th>
                      <th className="py-2 pl-3 text-right font-medium">Surpriză venituri</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {surprises.map((s) => (
                      <tr key={s.quarterLabel}>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                          {s.quarterLabel}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateRo(s.reportDate)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatNumber(s.epsEstimated, 2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatNumber(s.epsActual, 2)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                            s.epsSurprisePercent >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {formatPercent(s.epsSurprisePercent, 2, true)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatNumber(s.revenueEstimatedBillions, 2)} /{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {formatNumber(s.revenueActualBillions, 2)} mld.
                          </strong>
                        </td>
                        <td
                          className={`py-2.5 pl-3 text-right font-mono font-semibold tabular-nums ${
                            s.revenueSurprisePercent >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {formatPercent(s.revenueSurprisePercent, 2, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2. Companii similare (Peers) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Companii și instrumente similare (Peers)
                </h2>
                <ExplanationTrigger
                  termId="peersComparison"
                  label="Comparație cu companii similare"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Comparație directă pe aceiași indicatori fundamentali. Apasă pe orice ticker pentru a deschide analiza completă.
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Instrument</th>
                <th className="px-3 py-2.5 text-center font-medium">Notă Factori</th>
                <th className="px-3 py-2.5 text-right font-medium">Preț</th>
                <th className="px-3 py-2.5 text-right font-medium">Capitalizare</th>
                <th className="px-3 py-2.5 text-right font-medium">P/E</th>
                <th className="px-3 py-2.5 text-right font-medium">P/B</th>
                <th className="px-3 py-2.5 text-right font-medium">ROE</th>
                <th className="px-3 py-2.5 text-right font-medium">ROIC</th>
                <th className="px-3 py-2.5 text-right font-medium">Marjă netă</th>
                <th className="px-3 py-2.5 text-right font-medium">D/E</th>
                <th className="px-3 py-2.5 text-right font-medium">Rand. div.</th>
                <th className="py-2.5 pl-3 text-right font-medium">Creștere YoY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {peers.map((row) => (
                <tr
                  key={row.ticker}
                  className={
                    row.isCurrent
                      ? 'bg-blue-50/60 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="py-2.5 pr-4">
                    <button
                      type="button"
                      onClick={() => onSelectTicker(row.ticker)}
                      className="text-left hover:underline"
                    >
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {row.ticker}
                      </span>
                      <span className="ml-1.5 text-slate-800 dark:text-slate-200">{row.name}</span>
                    </button>
                  </td>
                  <td className={`px-3 py-2.5 text-center font-mono font-bold tabular-nums ${gradeBadgeClass(row.factorGrade)}`}>
                    {row.factorGrade}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(row.currentPrice, row.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatBillions(row.marketCapBillions, row.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.pe !== null ? `${formatNumber(row.pe, 1)}x` : UNAVAILABLE_LABEL}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.pb !== null ? `${formatNumber(row.pb, 2)}x` : UNAVAILABLE_LABEL}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.roe !== null ? formatPercent(row.roe, 1) : UNAVAILABLE_LABEL}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.roic !== null ? formatPercent(row.roic, 1) : UNAVAILABLE_LABEL}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.netMargin !== null ? formatPercent(row.netMargin, 1) : UNAVAILABLE_LABEL}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.debtToEquity !== null ? `${formatNumber(row.debtToEquity, 2)}x` : UNAVAILABLE_LABEL}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.dividendYield !== null ? formatPercent(row.dividendYield, 2) : UNAVAILABLE_LABEL}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.revenueGrowthPercent !== null
                      ? formatPercent(row.revenueGrowthPercent, 1, true)
                      : UNAVAILABLE_LABEL}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
