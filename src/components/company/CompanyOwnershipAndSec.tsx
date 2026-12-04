/**
 * Panou „Acționariat, Insideri, Short Interest, Răscumpărări & Rapoarte SEC/BVB/ETF”.
 * Respectă transparența strictă: orice câmp neaplicabil pieței locale sau ETF-urilor afișează „indisponibil”.
 */
import { ExternalLink, FileText, ShieldCheck } from 'lucide-react';
import type {
  CompanyProfile,
  CompanySeekingAlphaSupplement,
} from '../../types/finance';
import {
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { sanitizeExternalHttpUrl } from '../../utils/urlSanitizer';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';

interface CompanyOwnershipAndSecProps {
  company: CompanyProfile;
  supplement?: CompanySeekingAlphaSupplement | null;
  onExplain?: (termId: string, valueText?: string) => void;
}

export function CompanyOwnershipAndSec({
  company,
  supplement,
  onExplain,
}: CompanyOwnershipAndSecProps) {
  const ownership = supplement?.ownership;
  const filings = supplement?.secFilings ?? [];

  return (
    <div className="space-y-6">
      {/* 1. Structură acționariat, Short Interest & Răscumpărări */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col justify-between gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Acționariat, Short Interest și Răscumpărări — {company.ticker}
              </h2>
              <SourceAttribution
                source={ownership?.source ?? supplement?.source ?? company.source}
                lastUpdated={ownership?.lastUpdated ?? company.lastUpdated}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Dețineri instituționale</span>
              <ExplanationTrigger
                termId="institutionalOwnership"
                label="Acționariat instituțional"
                valueText={
                  ownership?.institutionalPercent !== null && ownership?.institutionalPercent !== undefined
                    ? formatPercent(ownership.institutionalPercent, 1)
                    : UNAVAILABLE_LABEL
                }
                onExplain={onExplain}
              />
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {ownership?.institutionalPercent !== null && ownership?.institutionalPercent !== undefined
                ? formatPercent(ownership.institutionalPercent, 1)
                : UNAVAILABLE_LABEL}
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              Insideri:{' '}
              {ownership?.insiderPercent !== null && ownership?.insiderPercent !== undefined
                ? formatPercent(ownership.insiderPercent, 2)
                : UNAVAILABLE_LABEL}{' '}
              · Free float:{' '}
              {ownership?.publicFloatPercent !== null && ownership?.publicFloatPercent !== undefined
                ? formatPercent(ownership.publicFloatPercent, 1)
                : UNAVAILABLE_LABEL}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Short Interest (% float)</span>
              <ExplanationTrigger
                termId="shortInterest"
                label="Short Interest"
                valueText={
                  ownership?.shortInterestPercentFloat !== null &&
                  ownership?.shortInterestPercentFloat !== undefined
                    ? formatPercent(ownership.shortInterestPercentFloat, 2)
                    : UNAVAILABLE_LABEL
                }
                onExplain={onExplain}
              />
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {ownership?.shortInterestPercentFloat !== null &&
              ownership?.shortInterestPercentFloat !== undefined
                ? formatPercent(ownership.shortInterestPercentFloat, 2)
                : UNAVAILABLE_LABEL}
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              Days to Cover:{' '}
              {ownership?.daysToCover !== null && ownership?.daysToCover !== undefined
                ? `${formatNumber(ownership.daysToCover, 1)} zile`
                : UNAVAILABLE_LABEL}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Randament răscumpărări</span>
              <ExplanationTrigger
                termId="buybackYield"
                label="Răscumpărări de acțiuni (Buyback Yield)"
                valueText={
                  ownership?.buybackYieldPercent !== null &&
                  ownership?.buybackYieldPercent !== undefined
                    ? formatPercent(ownership.buybackYieldPercent, 2)
                    : UNAVAILABLE_LABEL
                }
                onExplain={onExplain}
              />
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {ownership?.buybackYieldPercent !== null &&
              ownership?.buybackYieldPercent !== undefined
                ? formatPercent(ownership.buybackYieldPercent, 2)
                : UNAVAILABLE_LABEL}
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              Variație nr. acțiuni 1A:{' '}
              {ownership?.shareCountChange1YPercent !== null &&
              ownership?.shareCountChange1YPercent !== undefined
                ? formatPercent(ownership.shareCountChange1YPercent, 1, true)
                : UNAVAILABLE_LABEL}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Diluare / Răscumpărare 3A</span>
              <ExplanationTrigger
                termId="insiderTrading"
                label="Tranzacții insideri și diluare"
                onExplain={onExplain}
              />
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {ownership?.shareCountChange3YPercent !== null &&
              ownership?.shareCountChange3YPercent !== undefined
                ? formatPercent(ownership.shareCountChange3YPercent, 1, true)
                : UNAVAILABLE_LABEL}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {ownership?.shareCountChange3YPercent !== null &&
              ownership?.shareCountChange3YPercent !== undefined
                ? ownership.shareCountChange3YPercent < 0
                  ? 'Reducere netă a acțiunilor (anti-diluare)'
                  : 'Creștere a numărului de acțiuni (diluare)'
                : 'Nu se aplică acestui instrument'}
            </div>
          </div>
        </div>

        {/* Tabele: Top acționari instituționali + Tranzacții insideri */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Principalii acționari instituționali
            </h3>
            {!ownership || ownership.topInstitutionalHolders.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                Datele detaliate pe fonduri instituționale (13F) sunt <strong>{UNAVAILABLE_LABEL}</strong> pentru acest simbol.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <th className="px-3 py-2 font-medium">Instituție</th>
                      <th className="px-3 py-2 text-right font-medium">Deținere %</th>
                      <th className="px-3 py-2 text-right font-medium">Variație</th>
                      <th className="px-3 py-2 text-right font-medium">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {ownership.topInstitutionalHolders.map((h) => (
                      <tr key={h.name}>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {h.name}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatPercent(h.ownershipPercent, 2)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums ${
                            h.changePercent === null
                              ? 'text-slate-400'
                              : h.changePercent >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {h.changePercent !== null ? formatPercent(h.changePercent, 1, true) : UNAVAILABLE_LABEL}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateRo(h.asOfDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Tranzacții recente ale insiderilor (Form 4 / BVB)
            </h3>
            {!ownership || ownership.insiderTransactions.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                Tranzacțiile insiderilor sunt <strong>{UNAVAILABLE_LABEL}</strong> pentru acest instrument.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <th className="px-3 py-2 font-medium">Data</th>
                      <th className="px-3 py-2 font-medium">Persoană / Rol</th>
                      <th className="px-3 py-2 font-medium">Tip</th>
                      <th className="px-3 py-2 text-right font-medium">Acțiuni</th>
                      <th className="px-3 py-2 text-right font-medium">Valoare</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {ownership.insiderTransactions.map((t, idx) => (
                      <tr key={`${t.date}-${t.insiderName}-${idx}`}>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateRo(t.date)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {t.insiderName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.role}</div>
                        </td>
                        <td
                          className={`px-3 py-2 font-semibold ${
                            t.action === 'Cumpărare'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {t.action}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatNumber(t.shares, 0)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoney(t.totalValue, t.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Rapoarte oficiale SEC (10-K, 10-Q) / Rapoarte BVB / Prospecte ETF */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Rapoarte oficiale SEC (10-K / 10-Q) & Documente sursă
                </h2>
                <ExplanationTrigger
                  termId="secFilings"
                  label="Rapoarte oficiale SEC 10-K și 10-Q"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rezumate structurate pe secțiuni, cu trimitere directă la sursa oficială (SEC EDGAR, BVB sau administratorul fondului).
              </p>
            </div>
          </div>
        </div>

        {filings.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            Rapoartele SEC (10-K / 10-Q) sunt <strong>{UNAVAILABLE_LABEL}</strong> pentru acest emitent.
          </p>
        ) : (
          <div className="space-y-4">
            {filings.map((filing) => {
              const safeUrl = sanitizeExternalHttpUrl(filing.edgarUrl ?? undefined);
              return (
                <article
                  key={`${filing.formType}-${filing.periodLabel}`}
                  className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono font-semibold text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300">
                        {filing.formType}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {filing.periodLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Depus: {formatDateRo(filing.filedDate)}
                      </span>
                    </div>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/40"
                      >
                        <span>Deschide document oficial</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">{UNAVAILABLE_LABEL}</span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {filing.sections.map((sec) => (
                      <div key={sec.sectionTitle} className="space-y-1 text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {sec.sectionTitle}
                        </div>
                        <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                          {sec.summaryRo}
                        </p>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
