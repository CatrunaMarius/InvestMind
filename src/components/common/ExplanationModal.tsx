/**
 * Panoul unificat al Motorului de explicații InvestMind.
 * Afișează exact cele 8 secțiuni standardizate pentru orice indicator, termen sau grafic:
 * 1. Ce este (2 propoziții pe înțelesul începătorului)
 * 2. Formula și semnificația variabilelor
 * 3. Exemplu numeric cu o companie reală din portofoliu (sau generic)
 * 4. Cum se interpretează (Mic / Mediu / Mare, diferențiat pe sector)
 * 5. Capcane și limite
 * 6. Ce alți indicatori trebuie verificați împreună
 * 7. Comparație: compania vs. media sectorului vs. propriul istoric 5–10 ani
 * 8. Butoane AI: „Explică-mi mai simplu” și „Explică-mi mai în detaliu”
 */
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Compass,
  GitCompare,
  Layers,
  Link2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CompanyProfile,
  PortfolioSummary,
  ResolvedExplanation,
} from '../../types/finance';
import { resolveExplanationContext } from '../../utils/explanationEngine';

interface ExplanationModalProps {
  termId: string | null;
  currentValueText?: string;
  portfolioSummary: PortfolioSummary;
  activeCompany: CompanyProfile | null;
  companiesByTicker: Record<string, CompanyProfile>;
  onSelectTerm: (termId: string) => void;
  onClose: () => void;
  onRequestAiExplanation: (
    detail: 'simpler' | 'detailed',
    resolved: ResolvedExplanation,
  ) => void;
}

export function ExplanationModal({
  termId,
  currentValueText,
  portfolioSummary,
  activeCompany,
  companiesByTicker,
  onSelectTerm,
  onClose,
  onRequestAiExplanation,
}: ExplanationModalProps) {
  const [historyStack, setHistoryStack] = useState<string[]>([]);

  useEffect(() => {
    if (!termId) {
      setHistoryStack([]);
    }
  }, [termId]);

  useEffect(() => {
    if (!termId) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [termId, onClose]);

  const resolved = useMemo(() => {
    if (!termId) return null;
    return resolveExplanationContext(termId, {
      portfolioSummary,
      activeCompany,
      companiesByTicker,
      currentValueText: historyStack.length === 0 ? currentValueText : undefined,
    });
  }, [
    termId,
    portfolioSummary,
    activeCompany,
    companiesByTicker,
    currentValueText,
    historyStack.length,
  ]);

  if (!termId || !resolved) return null;

  const { definition, example, comparison, relatedDefinitions } = resolved;
  const activeSector = resolved.activeCompany?.sector;
  const sectorEntries = Object.entries(definition.interpretation.sectorDifferences);

  const handleJumpRelated = (nextId: string) => {
    if (nextId === definition.id) return;
    setHistoryStack((prev) => [...prev, definition.id]);
    onSelectTerm(nextId);
  };

  const handleBack = () => {
    if (historyStack.length === 0) return;
    const prevId = historyStack[historyStack.length - 1];
    setHistoryStack((prev) => prev.slice(0, -1));
    onSelectTerm(prevId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="explanation-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Antet modal */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {historyStack.length > 0 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  <span>Înapoi</span>
                </button>
              ) : null}
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {definition.category}
              </span>
              {resolved.currentValueText ? (
                <>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    Valoare curentă: {resolved.currentValueText}
                  </span>
                </>
              ) : null}
            </div>
            <h2
              id="explanation-modal-title"
              className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-slate-50"
            >
              {definition.term}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Închide explicația"
            className="shrink-0 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conținut cele 8 secțiuni */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm sm:px-6">
          {/* 1. Ce este */}
          <section className="space-y-1.5" aria-label="1. Ce este">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>1. Ce este, pe scurt</span>
            </h3>
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
              {definition.whatIs}
            </p>
          </section>

          {/* 2. Formula și variabilele */}
          <section
            className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40"
            aria-label="2. Formula și variabilele"
          >
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Calculator className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>2. Formula și semnificația variabilelor</span>
            </h3>
            <div className="rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              {definition.formula}
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {definition.variables.map((v) => (
                <li key={v.symbol} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                  <span className="shrink-0 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {v.symbol}:
                  </span>
                  <span>{v.meaning}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 3. Exemplu numeric (companie reală din portofoliu sau generic) */}
          <section
            className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
            aria-label="3. Exemplu numeric"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-300">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>3. Exemplu numeric</span>
              </h3>
              <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                {example.companyLabel}
              </span>
            </div>

            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {example.title}
            </p>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {example.inputs.map((inp) => (
                <div
                  key={inp}
                  className="rounded-md border border-blue-200/80 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-800 dark:border-blue-900/50 dark:bg-slate-900 dark:text-slate-200"
                >
                  {inp}
                </div>
              ))}
            </div>

            <ol className="space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {example.calculationSteps.map((step, idx) => (
                <li key={step} className="font-mono tabular-nums">
                  {idx + 1}. {step}
                </li>
              ))}
            </ol>

            <div className="flex flex-col justify-between gap-1 border-t border-blue-200/70 pt-2 text-xs sm:flex-row sm:items-center dark:border-blue-900/50">
              <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-300">
                Rezultat: {example.resultText}
              </span>
              <span className="text-slate-600 dark:text-slate-300">{example.takeaway}</span>
            </div>
          </section>

          {/* 4. Cum se interpretează (Mic / Mediu / Mare, diferențiat pe sector) */}
          <section className="space-y-3" aria-label="4. Cum se interpretează">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Compass className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>4. Cum se interpretează (diferențiat pe sector)</span>
            </h3>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Valoare mică
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {definition.interpretation.low}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                  Valoare medie
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {definition.interpretation.medium}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  Valoare mare
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {definition.interpretation.high}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-slate-100">Regula pe sectoare:</strong>{' '}
              {definition.interpretation.sectorNote}
            </div>

            {sectorEntries.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {sectorEntries.map(([sectorName, desc]) => {
                  const isCurrentSector = activeSector === sectorName;
                  return (
                    <div
                      key={sectorName}
                      className={`rounded-lg border p-2.5 text-xs ${
                        isCurrentSector
                          ? 'border-blue-400 bg-blue-50/70 dark:border-blue-700 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {sectorName}
                        </span>
                        {isCurrentSector ? (
                          <span className="font-medium text-blue-600 dark:text-blue-400">
                            Sector activ
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* 5. Capcane și limite */}
          <section
            className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20"
            aria-label="5. Capcane și limite"
          >
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>5. Capcane și limite (când induce în eroare)</span>
            </h3>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {definition.trapsAndLimits.map((trap) => (
                <li key={trap} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-1 text-amber-600 dark:text-amber-400">
                    •
                  </span>
                  <span>{trap}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 6. Ce alți indicatori trebuie verificați împreună */}
          <section className="space-y-2" aria-label="6. Indicatori de verificat împreună">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Link2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>6. Ce alți indicatori trebuie verificați împreună</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {relatedDefinitions.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => handleJumpRelated(rel.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:bg-blue-950/50 dark:hover:text-blue-300"
                >
                  <span>{rel.term}</span>
                  <ArrowRight className="h-3 w-3 opacity-70" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>

          {/* 7. Comparație: Companie vs. Media sectorului vs. Propriul istoric */}
          <section className="space-y-2.5" aria-label="7. Comparație context">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <GitCompare className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>7. Comparație: Companie vs. Media sectorului vs. Istoric 5–10 ani</span>
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {comparison.companyLabel}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {comparison.companyValueText}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {comparison.sectorLabel}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {comparison.sectorAverageText}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {comparison.historicalLabel}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {comparison.historicalRangeText}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{comparison.summaryNote}</p>
          </section>
        </div>

        {/* 8. Subsol cu butoane AI + închidere */}
        <div className="flex flex-col justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-center sm:px-6 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onRequestAiExplanation('simpler', resolved)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Explică-mi mai simplu</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestAiExplanation('detailed', resolved)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium whitespace-nowrap text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Explică-mi mai în detaliu</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="self-end rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 sm:self-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Închide
          </button>
        </div>
      </div>
    </div>
  );
}
