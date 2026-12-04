/**
 * Afișare discretă și clară a sursei de date și a orei ultimei actualizări.
 * Respectă regula de design fără etichete „pill” decorative.
 */
import { formatDateTimeRo } from '../../utils/formatters';

interface SourceAttributionProps {
  source: string;
  lastUpdated: string;
  fromCache?: boolean;
}

export function SourceAttribution({ source, lastUpdated, fromCache }: SourceAttributionProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span>Sursă: {source}</span>
      <span aria-hidden="true">·</span>
      <span className="tabular-nums">Actualizat: {formatDateTimeRo(lastUpdated)}</span>
      {fromCache ? (
        <>
          <span aria-hidden="true">·</span>
          <span>Din cache local</span>
        </>
      ) : null}
    </div>
  );
}
