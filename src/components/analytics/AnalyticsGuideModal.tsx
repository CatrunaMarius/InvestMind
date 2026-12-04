/**
 * Modal educativ pentru indicatorii de analiză a portofoliului.
 * Afișează formula, explicația în română, exemplul numeric pas-cu-pas și limitările.
 */
import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { AnalyticsGuide } from '../../types/finance';

interface AnalyticsGuideModalProps {
  guide: AnalyticsGuide | null;
  currentValueText?: string;
  onClose: () => void;
}

export function AnalyticsGuideModal({
  guide,
  currentValueText,
  onClose,
}: AnalyticsGuideModalProps) {
  useEffect(() => {
    if (!guide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guide, onClose]);

  if (!guide) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analytics-guide-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {guide.category} · Ghid educativ InvestMind
            </p>
            <h3 id="analytics-guide-title" className="mt-1 text-lg font-semibold">
              {guide.label}
            </h3>
            {currentValueText ? (
              <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Valoare curentă în portofoliul tău:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {currentValueText}
                </span>
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide explicația indicatorului"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm leading-relaxed">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200">
            Formulă: {guide.formulaSummary}
          </div>

          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Ce înseamnă</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.meaning}</p>
          </div>

          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Cum se interpretează</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.interpretation}</p>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
            <h4 className="text-sm font-semibold text-blue-900 dark:text-blue-200">
              {guide.numericExampleTitle}
            </h4>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-blue-950/90 dark:text-blue-100/90">
              {guide.numericExampleSteps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>

          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">La ce să fii atent</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.caveat}</p>
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            Am înțeles
          </button>
        </div>
      </div>
    </div>
  );
}
