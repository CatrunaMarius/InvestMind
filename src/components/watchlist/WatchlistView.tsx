/**
 * Modul Watchlist:
 * Urmărirea companiilor de interes cu prețuri-țintă personalizate, distanță procentuală
 * și notițe personale, sincronizate local și în Cloud Firestore.
 */
import { useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  BookmarkCheck,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CompanyProfile, CurrencyCode, WatchlistItem } from '../../types/finance';
import {
  formatDateRo,
  formatMoney,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { convertCurrency } from '../../utils/portfolioCalc';

interface WatchlistViewProps {
  items: WatchlistItem[];
  companies: CompanyProfile[];
  companiesByTicker: Record<string, CompanyProfile>;
  onUpsertItem: (item: WatchlistItem) => void;
  onDeleteItem: (id: string) => void;
  onInspectCompany: (ticker: string) => void;
  onCreateAlertForTicker: (ticker: string) => void;
}

export function WatchlistView({
  items,
  companies,
  companiesByTicker,
  onUpsertItem,
  onDeleteItem,
  onInspectCompany,
  onCreateAlertForTicker,
}: WatchlistViewProps) {
  const defaultCompany = companies[0];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ticker, setTicker] = useState<string>(defaultCompany?.ticker ?? 'KO');
  const [targetPrice, setTargetPrice] = useState<string>(
    defaultCompany ? String(Number((defaultCompany.currentPrice * 0.92).toFixed(2))) : '',
  );
  const [targetCurrency, setTargetCurrency] = useState<CurrencyCode>(
    defaultCompany?.currency ?? 'USD',
  );
  const [notes, setNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return [...items]
      .map((item) => {
        const cleanTicker = item.ticker.trim().toUpperCase();
        const company = companiesByTicker[cleanTicker];
        const currentInTargetCurr =
          company && company.currentPrice > 0
            ? convertCurrency(company.currentPrice, company.currency, item.targetCurrency)
            : null;
        const distancePct =
          currentInTargetCurr !== null &&
          item.targetPrice !== null &&
          item.targetPrice > 0
            ? ((currentInTargetCurr - item.targetPrice) / item.targetPrice) * 100
            : null;
        const atOrBelowTarget =
          currentInTargetCurr !== null &&
          item.targetPrice !== null &&
          currentInTargetCurr <= item.targetPrice;

        return {
          item,
          company,
          currentInTargetCurr,
          distancePct,
          atOrBelowTarget,
        };
      })
      .sort((a, b) => Number(b.atOrBelowTarget) - Number(a.atOrBelowTarget));
  }, [items, companiesByTicker]);

  const inBuyZoneCount = enriched.filter((e) => e.atOrBelowTarget).length;

  const handleSelectTicker = (nextTicker: string) => {
    const clean = nextTicker.trim().toUpperCase();
    setTicker(clean);
    const comp = companiesByTicker[clean];
    if (comp && !editingId) {
      setTargetCurrency(comp.currency);
      setTargetPrice(String(Number((comp.currentPrice * 0.92).toFixed(2))));
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setNotes('');
    setFormError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTicker = ticker.trim().toUpperCase();
    if (!cleanTicker || !/^[A-Z0-9.-]{1,16}$/.test(cleanTicker)) {
      setFormError('Introdu un simbol bursier valid (ex. KO, AAPL, TLV.RO).');
      return;
    }

    let parsedTarget: number | null = null;
    if (targetPrice.trim() !== '') {
      const n = Number(targetPrice);
      if (!Number.isFinite(n) || n <= 0) {
        setFormError('Prețul-țintă trebuie să fie mai mare ca 0 sau lăsat gol.');
        return;
      }
      parsedTarget = Number(n.toFixed(2));
    }

    const existing = editingId
      ? items.find((i) => i.id === editingId)
      : items.find((i) => i.ticker.toUpperCase() === cleanTicker);

    const nowIso = new Date().toISOString();
    const safeId =
      existing?.id ?? `watch-${cleanTicker.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    onUpsertItem({
      id: safeId,
      ticker: cleanTicker,
      targetPrice: parsedTarget,
      targetCurrency,
      notes: notes.trim().slice(0, 500),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });
    resetForm();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Watchlist & Prețuri-țintă
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Monitorizează companiile de interes înainte de cumpărare, cu prețuri-țintă personale și notițe de analiză.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums dark:text-slate-300">
          <span>
            Urmărite: <strong className="font-mono text-slate-900 dark:text-slate-100">{items.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Sub prețul-țintă:{' '}
            <strong className="font-mono text-green-600 dark:text-green-400">
              {inBuyZoneCount}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Formular adăugare / editare */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? `Editează ${ticker}` : 'Adaugă în Watchlist'}
            </h2>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                aria-label="Renunță la editare"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div>
              <label
                htmlFor="watch-ticker-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Simbol bursier
              </label>
              <input
                id="watch-ticker-input"
                list="watchlist-company-options"
                type="text"
                disabled={Boolean(editingId)}
                value={ticker}
                onChange={(e) => handleSelectTicker(e.target.value)}
                placeholder="ex. KO, AMZN, SNN.RO"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <datalist id="watchlist-company-options">
                {companies.map((c) => (
                  <option key={c.ticker} value={c.ticker}>
                    {c.name}
                  </option>
                ))}
              </datalist>
              {companiesByTicker[ticker.trim().toUpperCase()] ? (
                <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Preț curent:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatMoney(
                      companiesByTicker[ticker.trim().toUpperCase()].currentPrice,
                      companiesByTicker[ticker.trim().toUpperCase()].currency,
                    )}
                  </strong>
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor="watch-target-price"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Preț-țintă (opțional)
                </label>
                <input
                  id="watch-target-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder="ex. 60.00"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="watch-currency"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Monedă
                </label>
                <select
                  id="watch-currency"
                  value={targetCurrency}
                  onChange={(e) => setTargetCurrency(e.target.value as CurrencyCode)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="RON">RON</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="watch-notes"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Notițe de cercetare
              </label>
              <textarea
                id="watch-notes"
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ex. Ce multiplu P/E sau randament aștepți înainte să cumperi?"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {formError ? (
              <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
            ) : null}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              {editingId ? (
                <>
                  <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Salvează modificările</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Adaugă / Actualizează în Watchlist</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Listă Watchlist */}
        <section className="rounded-xl border border-slate-200 bg-white xl:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Companii urmărite ({enriched.length})
            </h2>
          </div>

          {enriched.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Watchlist-ul tău este gol.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Adaugă companii din formularul alăturat sau direct din Screener și pagina Companie.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {enriched.map(({ item, company, currentInTargetCurr, distancePct, atOrBelowTarget }) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-start dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectCompany(item.ticker)}
                        className="font-mono text-base font-bold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {item.ticker}
                      </button>
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        {company ? company.name : item.ticker}
                      </span>
                      {company ? (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          · {company.sector} · {company.country}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-xs tabular-nums">
                      <span className="text-slate-600 dark:text-slate-300">
                        Preț curent:{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {currentInTargetCurr !== null
                            ? formatMoney(currentInTargetCurr, item.targetCurrency)
                            : UNAVAILABLE_LABEL}
                        </strong>
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        Preț-țintă:{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {item.targetPrice !== null
                            ? formatMoney(item.targetPrice, item.targetCurrency)
                            : 'Nesetat'}
                        </strong>
                      </span>
                      {distancePct !== null ? (
                        <span
                          className={`font-semibold ${
                            atOrBelowTarget
                              ? 'text-green-600 dark:text-green-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {atOrBelowTarget
                            ? `Sub țintă (${formatPercent(distancePct, 1, true)})`
                            : `Peste țintă (${formatPercent(distancePct, 1, true)})`}
                        </span>
                      ) : null}
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.notes || 'Fără notițe adăugate.'}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Actualizat: {formatDateRo(item.updatedAt.slice(0, 10))}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onCreateAlertForTicker(item.ticker)}
                      title="Creează alertă de preț"
                      aria-label={`Setează alertă pentru ${item.ticker}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Alertă</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setTicker(item.ticker);
                        setTargetPrice(item.targetPrice !== null ? String(item.targetPrice) : '');
                        setTargetCurrency(item.targetCurrency);
                        setNotes(item.notes);
                        setFormError(null);
                      }}
                      aria-label={`Editează ${item.ticker} din Watchlist`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      aria-label={`Elimină ${item.ticker} din Watchlist`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
