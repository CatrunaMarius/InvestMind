/**
 * Modal educativ accesibil declanșat de butonul „?” de lângă fiecare indicator fundamental.
 * Afișează cele 4 dimensiuni cerute: ce înseamnă, cum se interpretează, valori bune și dependența de sector.
 */
import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { IndicatorGuide } from '../../types/finance';

interface InfoTooltipModalProps {
  guide: IndicatorGuide | null;
  currentValueText?: string;
  onClose: () => void;
}

export function InfoTooltipModal({ guide, currentValueText, onClose }: InfoTooltipModalProps) {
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
      aria-labelledby="indicator-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Ghid indicator financiar
            </p>
            <h3 id="indicator-guide-title" className="mt-1 text-lg font-semibold">
              {guide.label}
            </h3>
            {currentValueText ? (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Valoare curentă afișată: <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{currentValueText}</span>
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide explicația"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm leading-relaxed">
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Ce înseamnă</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.meaning}</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Cum se interpretează</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.interpretation}</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Ce valori sunt considerate bune</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.goodValues}</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">De ce depinde de sector</h4>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{guide.sectorDependency}</p>
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Am înțeles
          </button>
        </div>
      </div>
    </div>
  );
}
