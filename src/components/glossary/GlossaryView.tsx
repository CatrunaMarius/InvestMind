/**
 * Modul Glosar căutabil — reunește toate definițiile din fișierul central JSON
 * (indicatori fundamentali, dividende, risc & portofoliu, macroeconomie și grafice).
 * Apăsarea oricărui termen deschide panoul complet în 8 secțiuni din Motorul de explicații.
 */
import { useMemo, useState } from 'react';
import { ArrowRight, BookOpenCheck, HelpCircle, Search, X } from 'lucide-react';
import type { ExplanationCategory } from '../../types/finance';
import {
  EXPLANATION_CATEGORIES,
  listAllExplanations,
  searchGlossaryExplanations,
} from '../../utils/explanationEngine';

interface GlossaryViewProps {
  onExplain: (termId: string) => void;
}

const FEATURED_TERM_IDS = [
  'pe',
  'roic',
  'payoutRatio',
  'sharpe',
  'yieldCurve',
  'inflation',
];

export function GlossaryView({ onExplain }: GlossaryViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ExplanationCategory | 'ALL'>('ALL');

  const allItems = useMemo(() => listAllExplanations(), []);

  const filteredItems = useMemo(
    () => searchGlossaryExplanations(query, category),
    [query, category],
  );

  const featuredItems = useMemo(
    () => allItems.filter((item) => FEATURED_TERM_IDS.includes(item.id)),
    [allItems],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: allItems.length };
    for (const cat of EXPLANATION_CATEGORIES) {
      counts[cat] = allItems.filter((i) => i.category === cat).length;
    }
    return counts;
  }, [allItems]);

  return (
    <div className="space-y-6">
      {/* Antet Glosar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Glosar financiar și indicatori
          </h1>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Toți indicatorii, formulele, graficele și termenii macroeconomici din InvestMind într-un singur loc ({allItems.length} definiții). Apasă pe orice termen pentru explicația completă în 8 pași cu exemplu real din portofoliul tău.
          </p>
        </div>
      </div>

      {/* Căutare + termeni rapizi (inclusiv macroeconomie) */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Caută după nume, formulă sau cuvânt-cheie (ex. P/E, ROIC, Sharpe, curba randamentelor, inflație)..."
              aria-label="Caută în glosarul financiar"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Șterge căutarea"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {filteredItems.length} din {allItems.length} termeni
          </div>
        </div>

        {/* Selector categorii */}
        <div
          role="tablist"
          aria-label="Categorii glosar"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={category === 'ALL'}
            onClick={() => setCategory('ALL')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              category === 'ALL'
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Toate ({categoryCounts.ALL})
          </button>
          {EXPLANATION_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              onClick={() => setCategory(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                category === cat
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {cat} ({categoryCounts[cat] ?? 0})
            </button>
          ))}
        </div>

        {/* Acces rapid termeni esențiali + macroeconomie */}
        {!query && category === 'ALL' ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="font-medium text-slate-500 dark:text-slate-400">
              Repere rapide:
            </span>
            {featuredItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onExplain(item.id)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-blue-300"
              >
                <HelpCircle className="h-3 w-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>{item.shortName}</span>
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {/* Rezultate Glosar */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Niciun termen nu corespunde căutării „{query}”.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Încearcă un termen mai scurt (de ex. „P/E”, „FCF”, „dividend”, „curba”, „inflație”).
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('ALL');
            }}
            className="mt-4 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Resetează căutarea
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {item.category}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {item.unit}
                  </span>
                </div>

                <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {item.term}
                </h2>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.whatIs}
                </p>

                <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  {item.formula}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <BookOpenCheck className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>8 pași + exemplu real</span>
                </span>
                <button
                  type="button"
                  onClick={() => onExplain(item.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-blue-600"
                >
                  <span>Deschide explicația</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
