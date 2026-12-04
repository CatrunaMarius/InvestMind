/**
 * Buton compact „?” reutilizabil în toată aplicația pentru Motorul de explicații InvestMind.
 */
import { HelpCircle } from 'lucide-react';

interface ExplanationTriggerProps {
  termId: string;
  label: string;
  valueText?: string;
  onExplain?: (termId: string, valueText?: string) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function ExplanationTrigger({
  termId,
  label,
  valueText,
  onExplain,
  size = 'sm',
  className = '',
}: ExplanationTriggerProps) {
  if (!onExplain) return null;

  const iconClass = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onExplain(termId, valueText);
      }}
      aria-label={`Explicație completă pentru ${label}`}
      title={`Vezi explicația completă pentru ${label}`}
      data-explain-term={termId}
      className={`inline-flex shrink-0 items-center justify-center rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-500 dark:hover:bg-blue-950/60 dark:hover:text-blue-400 ${className}`}
    >
      <HelpCircle className={iconClass} aria-hidden="true" />
    </button>
  );
}
