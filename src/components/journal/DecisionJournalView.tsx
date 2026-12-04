/**
 * Modul: Jurnal de decizii
 * Permite notarea motivului, prețului țintă, riscurilor și emoției pentru fiecare tranzacție,
 * compară evoluția reală la 3 / 6 / 12 luni față de așteptările inițiale și identifică
 * tipare recurente în greșeli (vânzări din panică, FOMO, exces de încredere).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookText,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Search,
  TrendingDown,
  X,
} from 'lucide-react';
import type {
  BehavioralPatternType,
  CompanyProfile,
  CurrencyCode,
  DecisionEmotion,
  DecisionHorizonCheckpoint,
  DecisionJournalEntry,
  DecisionReview,
  Transaction,
} from '../../types/finance';
import {
  DECISION_EMOTIONS,
  EMOTION_MAP,
  evaluateDecisionJournal,
} from '../../utils/decisionJournalCalc';
import { formatDateRo, formatMoney, formatPercent } from '../../utils/formatters';

interface DecisionJournalViewProps {
  transactions: Transaction[];
  entriesByTxId: Record<string, DecisionJournalEntry>;
  companiesByTicker: Record<string, CompanyProfile>;
  onSaveEntry: (entry: DecisionJournalEntry) => void;
  onDeleteEntry?: (transactionId: string) => void;
  onInspectCompany: (ticker: string) => void;
  onOpenNewTransactionModal: () => void;
}

type PatternFilter = 'all' | BehavioralPatternType | 'unjournaled';

const PATTERN_LABELS: Record<BehavioralPatternType, string> = {
  panic_selling: 'Vânzare din panică',
  fomo_chasing: 'FOMO / Urmărire raliu',
  overconfidence: 'Exces de încredere',
  disciplined_patience: 'Disciplină confirmată',
};

function getOutcomeTextClass(status: DecisionHorizonCheckpoint['outcomeStatus']): string {
  if (status === 'confirmat') return 'text-green-600 dark:text-green-400';
  if (status === 'infirmat') return 'text-red-600 dark:text-red-400';
  if (status === 'neutru') return 'text-amber-600 dark:text-amber-400';
  return 'text-slate-500 dark:text-slate-400';
}

function getOutcomeLabel(status: DecisionHorizonCheckpoint['outcomeStatus']): string {
  if (status === 'confirmat') return 'Confirmat';
  if (status === 'infirmat') return 'Infirmat';
  if (status === 'neutru') return 'Neutru';
  return 'În așteptare';
}

function getPatternTextClass(pattern: BehavioralPatternType): string {
  if (pattern === 'panic_selling' || pattern === 'fomo_chasing') {
    return 'text-red-600 dark:text-red-400';
  }
  if (pattern === 'overconfidence') {
    return 'text-amber-600 dark:text-amber-400';
  }
  return 'text-green-600 dark:text-green-400';
}

function getEmotionTextClass(emotion: DecisionEmotion): string {
  const cat = EMOTION_MAP[emotion]?.category ?? 'neutru';
  if (cat === 'disciplinat') return 'text-green-600 dark:text-green-400';
  if (emotion === 'panica' || emotion === 'fomo' || emotion === 'lacomie') {
    return 'text-red-600 dark:text-red-400';
  }
  if (cat === 'riscant') return 'text-amber-600 dark:text-amber-400';
  return 'text-slate-600 dark:text-slate-300';
}

interface JournalEditorModalProps {
  review: DecisionReview | null;
  onClose: () => void;
  onSave: (entry: DecisionJournalEntry) => void;
}

function JournalEditorModal({ review, onClose, onSave }: JournalEditorModalProps) {
  const [emotion, setEmotion] = useState<DecisionEmotion>('calm_analitic');
  const [targetPrice, setTargetPrice] = useState('');
  const [targetCurrency, setTargetCurrency] = useState<CurrencyCode>('USD');
  const [reason, setReason] = useState('');
  const [risks, setRisks] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!review) return;
    setEmotion(review.entry?.emotion ?? 'calm_analitic');
    setTargetPrice(
      review.entry?.targetPrice !== null && review.entry?.targetPrice !== undefined
        ? String(review.entry.targetPrice)
        : '',
    );
    setTargetCurrency(review.entry?.targetCurrency ?? review.transaction.currency);
    setReason(review.entry?.reason ?? '');
    setRisks(review.entry?.risks ?? '');
    setError(null);
  }, [review]);

  if (!review) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    let parsedTarget: number | null = null;
    if (targetPrice.trim() !== '') {
      const n = Number(targetPrice);
      if (!Number.isFinite(n) || n <= 0) {
        setError('Prețul țintă trebuie să fie un număr pozitiv.');
        return;
      }
      parsedTarget = n;
    }

    if (reason.trim().length < 3) {
      setError('Descrie pe scurt motivul deciziei (minim 3 caractere).');
      return;
    }

    onSave({
      transactionId: review.transaction.id,
      reason: reason.trim().slice(0, 500),
      targetPrice: parsedTarget,
      targetCurrency,
      risks: risks.trim().slice(0, 500),
      emotion,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-editor-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 id="journal-editor-title" className="text-lg font-semibold">
              Jurnal decizie · {review.transaction.ticker}
            </h2>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {review.transaction.type === 'BUY' ? 'Cumpărare' : 'Vânzare'} ·{' '}
              {formatDateRo(review.transaction.date)} ·{' '}
              {formatMoney(review.transaction.price, review.transaction.currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide editorul jurnalului"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="je-emotion"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Emoția din momentul deciziei
              </label>
              <select
                id="je-emotion"
                value={emotion}
                onChange={(e) => setEmotion(e.target.value as DecisionEmotion)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {DECISION_EMOTIONS.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="je-target"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Preț țintă ({targetCurrency})
              </label>
              <input
                id="je-target"
                type="number"
                step="any"
                min="0"
                placeholder="ex. 260"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {EMOTION_MAP[emotion].descriptionRo}
          </p>

          <div>
            <label
              htmlFor="je-reason"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Motivul tranzacției
            </label>
            <textarea
              id="je-reason"
              rows={3}
              maxLength={500}
              placeholder="De ce ai făcut această tranzacție în acel moment?"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="je-risks"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Riscuri identificate
            </label>
            <textarea
              id="je-risks"
              rows={2}
              maxLength={500}
              placeholder="Ce argumente contrare sau riscuri majore ai luat în calcul?"
              value={risks}
              onChange={(e) => setRisks(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {error ? (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Anulează
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              Salvează în jurnal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DecisionJournalView({
  transactions,
  entriesByTxId,
  companiesByTicker,
  onSaveEntry,
  onInspectCompany,
  onOpenNewTransactionModal,
}: DecisionJournalViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [emotionFilter, setEmotionFilter] = useState<'all' | DecisionEmotion>('all');
  const [patternFilter, setPatternFilter] = useState<PatternFilter>('all');
  const [editingReview, setEditingReview] = useState<DecisionReview | null>(null);

  const summary = useMemo(
    () => evaluateDecisionJournal(transactions, entriesByTxId, companiesByTicker),
    [transactions, entriesByTxId, companiesByTicker],
  );

  const filteredReviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.reviews.filter((rev) => {
      if (emotionFilter !== 'all' && rev.entry?.emotion !== emotionFilter) {
        return false;
      }
      if (patternFilter === 'unjournaled' && rev.entry !== null) {
        return false;
      }
      if (
        patternFilter !== 'all' &&
        patternFilter !== 'unjournaled' &&
        !rev.detectedPatterns.includes(patternFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        rev.transaction.ticker.toLowerCase().includes(q) ||
        rev.companyName.toLowerCase().includes(q) ||
        (rev.entry?.reason.toLowerCase().includes(q) ?? false) ||
        (rev.entry?.risks.toLowerCase().includes(q) ?? false)
      );
    });
  }, [summary.reviews, searchQuery, emotionFilter, patternFilter]);

  const mistakePatternsCount = summary.patterns.filter(
    (p) => p.type !== 'disciplined_patience',
  ).length;

  return (
    <div className="space-y-6">
      {/* Antet modul */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Jurnal de decizii
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Compară la 3, 6 și 12 luni ce a ieșit față de așteptările inițiale și identifică
            tiparele emoționale din greșelile recurente.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewTransactionModal}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Tranzacție cu jurnal</span>
        </button>
      </div>

      {/* Bandă KPI */}
      <section
        aria-label="Indicatori jurnal de decizii"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Decizii documentate
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {summary.documentedCount} / {summary.totalTransactions}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Acoperire {Math.round(summary.documentationRatePercent)}% din istoric
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Orizonturi confirmate (3/6/12L)
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {summary.thesisAccuracyPercent !== null
              ? `${Math.round(summary.thesisAccuracyPercent)}%`
              : '—'}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {summary.confirmedCheckpointsCount} / {summary.evaluatedCheckpointsCount} repere validate
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Calm vs. Decizii emoționale
          </p>
          <p className="mt-2 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {summary.avgCalmReturnPercent !== null
              ? formatPercent(summary.avgCalmReturnPercent, 1, true)
              : '—'}{' '}
            <span className="text-sm font-normal text-slate-400">vs</span>{' '}
            {summary.avgEmotionalReturnPercent !== null
              ? formatPercent(summary.avgEmotionalReturnPercent, 1, true)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Medie pe ultimul orizont evaluat (3/6/12L)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tipare de eroare detectate
          </p>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              mistakePatternsCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-green-600 dark:text-green-400'
            }`}
          >
            {mistakePatternsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Panică, FOMO și exces de încredere
          </p>
        </div>
      </section>

      {/* Secțiune: Tipare identificate în greșelile mele */}
      <section
        aria-label="Tipare identificate în decizii"
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tipare identificate în deciziile și greșelile mele
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Analiză automată a corelației dintre emoția declarată, țintele stabilite și evoluția
              prețului la 3, 6 și 12 luni.
            </p>
          </div>
        </div>

        {summary.patterns.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            Nu există încă suficiente tranzacții documentate pentru a extrage tipare
            comportamentale. Completează jurnalul pe tranzacțiile tale pentru monitorizarea vânzărilor
            din panică, a FOMO-ului și a excesului de încredere.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {summary.patterns.map((pattern, idx) => {
              const Icon =
                pattern.severity === 'pozitiv'
                  ? CheckCircle2
                  : pattern.severity === 'ridicat'
                    ? TrendingDown
                    : AlertTriangle;
              const accentClass =
                pattern.severity === 'pozitiv'
                  ? 'text-green-600 dark:text-green-400'
                  : pattern.severity === 'ridicat'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-600 dark:text-amber-400';
              const spanClass =
                summary.patterns.length % 2 === 1 && idx === summary.patterns.length - 1
                  ? 'lg:col-span-2'
                  : '';

              return (
                <article
                  key={pattern.id}
                  className={`flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800 ${spanClass}`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Icon className={`h-4 w-4 shrink-0 ${accentClass}`} aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {pattern.title}
                        </h3>
                      </div>
                      <span className={`font-mono text-xs font-semibold tabular-nums ${accentClass}`}>
                        {pattern.count} {pattern.count === 1 ? 'caz' : 'cazuri'} ·{' '}
                        {pattern.affectedTickers.join(', ')}
                      </span>
                    </div>

                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {pattern.evidenceRo.map((ev, idx) => (
                        <li key={idx} className="leading-relaxed">
                          • {ev}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <p className="border-t border-slate-100 pt-2.5 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                    <span className="font-semibold">Corecție practică:</span>{' '}
                    {pattern.recommendationRo}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Tabel comparativ: Rezultate per emoție */}
      {summary.emotionStats.length > 0 ? (
        <section
          aria-label="Impactul emoțiilor asupra rezultatelor"
          className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Performanță istorică pe stări emoționale
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pentru cumpărări contează creșterea ulterioară; pentru vânzări, scăderea evitată sau
              oportunitatea ratată după ieșire.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3">Emoție declarată</th>
                  <th className="px-4 py-3 text-right">Tranzacții</th>
                  <th className="px-4 py-3 text-right">Cumpărări / Vânzări</th>
                  <th className="px-4 py-3 text-right">Rată de reușită</th>
                  <th className="px-5 py-3 text-right">Randament mediu decizie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {summary.emotionStats.map((stat) => (
                  <tr
                    key={stat.emotion}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className={`px-5 py-3 font-medium ${getEmotionTextClass(stat.emotion)}`}>
                      {stat.label}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {stat.count}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {stat.buyCount} BUY / {stat.sellCount} SELL
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {stat.winRatePercent !== null ? `${Math.round(stat.winRatePercent)}%` : '—'}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono font-semibold tabular-nums ${
                        (stat.avgDecisionReturnPercent ?? 0) >= 0
                          ? 'text-green-600 dark:text-green-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {stat.avgDecisionReturnPercent !== null
                        ? formatPercent(stat.avgDecisionReturnPercent, 1, true)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Lista detaliată: Ce am crezut vs. ce a ieșit la 3 / 6 / 12 luni */}
      <section
        aria-label="Evaluare decizii la 3, 6 și 12 luni"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Verificare la 3 / 6 / 12 luni: Ce am crezut vs. ce a ieșit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filteredReviews.length} din {summary.reviews.length} tranzacții afișate
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Caută simbol sau motiv..."
                aria-label="Filtrează jurnalul"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <select
              aria-label="Filtrează după emoție"
              value={emotionFilter}
              onChange={(e) => setEmotionFilter(e.target.value as 'all' | DecisionEmotion)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">Toate emoțiile</option>
              {DECISION_EMOTIONS.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrează după tipar"
              value={patternFilter}
              onChange={(e) => setPatternFilter(e.target.value as PatternFilter)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">Toate tiparele</option>
              <option value="panic_selling">Vânzări din panică</option>
              <option value="fomo_chasing">FOMO</option>
              <option value="overconfidence">Exces de încredere</option>
              <option value="disciplined_patience">Disciplină confirmată</option>
              <option value="unjournaled">Fără jurnal completat</option>
            </select>
          </div>
        </div>

        {summary.reviews.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <BookText className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              Nu există tranzacții în portofoliu momentan.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Adaugă o tranzacție cu motiv, preț țintă, riscuri și emoție pentru a începe evaluarea
              la 3, 6 și 12 luni.
            </p>
            <button
              type="button"
              onClick={onOpenNewTransactionModal}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Adaugă prima tranzacție</span>
            </button>
          </div>
        ) : filteredReviews.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nicio decizie nu corespunde filtrelor selectate.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setEmotionFilter('all');
                setPatternFilter('all');
              }}
              className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Resetează filtrele
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredReviews.map((rev) => {
              const { transaction: tx, entry } = rev;
              const comp = companiesByTicker[tx.ticker];
              const dispCurrency = comp?.currency ?? tx.currency;

              return (
                <article
                  key={tx.id}
                  className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                >
                  {/* Rând superior: Identificator tranzacție + emoție + acțiune editare */}
                  <div className="flex flex-col justify-between gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <button
                        type="button"
                        onClick={() => onInspectCompany(tx.ticker)}
                        className="font-mono text-sm font-bold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {tx.ticker}
                      </button>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {tx.type === 'BUY' ? 'Cumpărare' : 'Vânzare'}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatDateRo(tx.date)}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {tx.quantity} acț. × {formatMoney(tx.price, tx.currency)}
                      </span>
                      {entry ? (
                        <>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className={`font-semibold ${getEmotionTextClass(entry.emotion)}`}>
                            {EMOTION_MAP[entry.emotion].label}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            Jurnal necompletat
                          </span>
                        </>
                      )}
                      {rev.detectedPatterns.map((pat) => (
                        <span key={pat} className={`font-semibold ${getPatternTextClass(pat)}`}>
                          · {PATTERN_LABELS[pat]}
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingReview(rev)}
                      className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 sm:self-auto dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{entry ? 'Editează jurnal' : 'Completează jurnal'}</span>
                    </button>
                  </div>

                  {/* Conținut: Ce am crezut vs. Evaluare 3/6/12 luni */}
                  <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2 text-xs lg:col-span-5">
                      <div>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Ce am crezut (motiv):{' '}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">
                          {entry?.reason?.trim()
                            ? entry.reason
                            : 'Necompletat — adaugă motivul ca să poți evalua obiectiv decizia.'}
                        </span>
                      </div>

                      <div>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Riscuri notate:{' '}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">
                          {entry?.risks?.trim()
                            ? entry.risks
                            : 'Niciun risc documentat la execuție.'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 font-mono tabular-nums">
                        <span>
                          <span className="text-slate-500 dark:text-slate-400">Preț țintă: </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {entry?.targetPrice
                              ? formatMoney(entry.targetPrice, entry.targetCurrency)
                              : 'nesetat'}
                          </span>
                          {rev.targetUpsideExpectedPercent !== null ? (
                            <span className="text-slate-500 dark:text-slate-400">
                              {' '}
                              ({formatPercent(rev.targetUpsideExpectedPercent, 1, true)})
                            </span>
                          ) : null}
                        </span>
                        <span>
                          <span className="text-slate-500 dark:text-slate-400">Preț curent: </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {rev.currentPrice !== null
                              ? formatMoney(rev.currentPrice, dispCurrency)
                              : 'indisponibil'}
                          </span>
                          {rev.returnSinceTradePercent !== null ? (
                            <span
                              className={
                                rev.returnSinceTradePercent >= 0
                                  ? 'text-green-600 dark:text-green-400'
                                  : 'text-red-600 dark:text-red-400'
                              }
                            >
                              {' '}
                              ({formatPercent(rev.returnSinceTradePercent, 1, true)})
                            </span>
                          ) : null}
                        </span>
                      </div>
                    </div>

                    {/* Grid 3 / 6 / 12 luni */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:col-span-7">
                      {rev.checkpoints.map((cp) => (
                        <div
                          key={cp.months}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                              +{cp.months} luni
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${getOutcomeTextClass(cp.outcomeStatus)}`}
                            >
                              {cp.outcomeStatus === 'in_asteptare' ? (
                                <Clock className="h-3 w-3" aria-hidden="true" />
                              ) : null}
                              <span>{getOutcomeLabel(cp.outcomeStatus)}</span>
                            </span>
                          </div>

                          <div className="mt-1.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50">
                            {cp.actualPrice !== null
                              ? formatMoney(cp.actualPrice, dispCurrency)
                              : 'În așteptare'}
                          </div>

                          {cp.priceReturnPercent !== null ? (
                            <div
                              className={`font-mono text-xs font-medium tabular-nums ${
                                cp.priceReturnPercent >= 0
                                  ? 'text-green-600 dark:text-green-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {formatPercent(cp.priceReturnPercent, 1, true)} față de execuție
                            </div>
                          ) : null}

                          <p className="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                            {cp.noteRo}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <JournalEditorModal
        review={editingReview}
        onClose={() => setEditingReview(null)}
        onSave={onSaveEntry}
      />
    </div>
  );
}
