/**
 * Modal pentru adăugarea sau editarea unei tranzacții în portofoliu,
 * incluzând secțiunea de Jurnal de decizie (motiv, preț țintă, riscuri, emoție).
 * Include validare strictă în limba română (fără valori silențioase de fallback).
 */
import { useEffect, useState, type FormEvent } from 'react';
import { BookText, X } from 'lucide-react';
import type {
  CompanyProfile,
  CurrencyCode,
  DecisionEmotion,
  DecisionJournalEntry,
  PortfolioAccount,
  Transaction,
  TransactionType,
} from '../../types/finance';
import { DECISION_EMOTIONS } from '../../utils/decisionJournalCalc';
import { formatDateRo, formatNumber } from '../../utils/formatters';
import { describeFxSnapshotAtDate } from '../../utils/fxRates';
import { validateTransactionInput } from '../../utils/portfolioCalc';

interface TransactionModalProps {
  open: boolean;
  editingTransaction: Transaction | null;
  initialJournal?: DecisionJournalEntry | null;
  companies: CompanyProfile[];
  portfolios?: PortfolioAccount[];
  defaultPortfolioId?: string;
  onClose: () => void;
  onSave: (tx: Transaction, journal: DecisionJournalEntry | null) => void;
}

export function TransactionModal({
  open,
  editingTransaction,
  initialJournal,
  companies,
  portfolios,
  defaultPortfolioId,
  onClose,
  onSave,
}: TransactionModalProps) {
  const resolveDefaultPortfolioId = () => {
    if (defaultPortfolioId && defaultPortfolioId !== 'ALL') return defaultPortfolioId;
    return portfolios?.[0]?.id ?? 'pf-dividende';
  };

  const [portfolioId, setPortfolioId] = useState<string>(resolveDefaultPortfolioId);
  const [ticker, setTicker] = useState('AAPL');
  const [type, setType] = useState<TransactionType>('BUY');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState('2026-12-01');
  const [commission, setCommission] = useState('0');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [notes, setNotes] = useState('');

  // Câmpuri Jurnal de decizie
  const [emotion, setEmotion] = useState<DecisionEmotion>('calm_analitic');
  const [targetPrice, setTargetPrice] = useState('');
  const [reason, setReason] = useState('');
  const [risks, setRisks] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (editingTransaction) {
      setPortfolioId(editingTransaction.portfolioId || resolveDefaultPortfolioId());
      setTicker(editingTransaction.ticker);
      setType(editingTransaction.type);
      setQuantity(
        editingTransaction.type === 'SPLIT'
          ? String(editingTransaction.splitRatio ?? editingTransaction.quantity)
          : String(editingTransaction.quantity),
      );
      setPrice(String(editingTransaction.price));
      setDate(editingTransaction.date);
      setCommission(String(editingTransaction.commission));
      setCurrency(editingTransaction.currency);
      setNotes(editingTransaction.notes ?? '');

      setEmotion(initialJournal?.emotion ?? 'calm_analitic');
      setTargetPrice(
        initialJournal?.targetPrice !== null && initialJournal?.targetPrice !== undefined
          ? String(initialJournal.targetPrice)
          : '',
      );
      setReason(initialJournal?.reason ?? '');
      setRisks(initialJournal?.risks ?? '');
    } else {
      const first = companies[0];
      setPortfolioId(resolveDefaultPortfolioId());
      setTicker(first ? first.ticker : 'AAPL');
      setType('BUY');
      setQuantity('');
      setPrice(first ? String(first.currentPrice) : '');
      setDate(new Date().toISOString().slice(0, 10));
      setCommission('0');
      setCurrency(first ? first.currency : 'USD');
      setNotes('');

      setEmotion('calm_analitic');
      setTargetPrice('');
      setReason('');
      setRisks('');
    }
    setErrors({});
  }, [open, editingTransaction, initialJournal, companies, defaultPortfolioId]);

  if (!open) return null;

  const handleTickerChange = (nextTicker: string) => {
    setTicker(nextTicker);
    const match = companies.find((c) => c.ticker === nextTicker);
    if (match && !editingTransaction) {
      setCurrency(match.currency);
      if (type === 'SPLIT' || type === 'STOCK_DIVIDEND') {
        setPrice('0');
      } else {
        setPrice(String(match.currentPrice));
      }
    }
  };

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (!editingTransaction) {
      if (nextType === 'SPLIT' || nextType === 'STOCK_DIVIDEND') {
        setPrice('0');
      } else {
        const match = companies.find((c) => c.ticker === ticker);
        if (match && (!price || Number(price) === 0)) {
          setPrice(String(match.currentPrice));
        }
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedQty = Number(quantity);
    const parsedPrice = price.trim() === '' && (type === 'SPLIT' || type === 'STOCK_DIVIDEND') ? 0 : Number(price);
    const parsedCommission = commission.trim() === '' ? 0 : Number(commission);

    const check = validateTransactionInput({
      ticker,
      type,
      quantity: parsedQty,
      price: parsedPrice,
      splitRatio: type === 'SPLIT' ? parsedQty : undefined,
      date,
      commission: parsedCommission,
    });

    const nextErrors = { ...check.errors };
    let parsedTargetPrice: number | null = null;
    if (targetPrice.trim() !== '') {
      const num = Number(targetPrice);
      if (!Number.isFinite(num) || num <= 0) {
        nextErrors.targetPrice = 'Prețul țintă trebuie să fie mai mare ca 0.';
      } else {
        parsedTargetPrice = num;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const txId = editingTransaction
      ? editingTransaction.id
      : `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const hasJournalContent =
      reason.trim().length > 0 ||
      risks.trim().length > 0 ||
      parsedTargetPrice !== null ||
      (initialJournal !== undefined && initialJournal !== null) ||
      emotion !== 'calm_analitic';

    const journalEntry: DecisionJournalEntry | null = hasJournalContent
      ? {
          transactionId: txId,
          reason: reason.trim().slice(0, 500),
          targetPrice: parsedTargetPrice,
          targetCurrency: initialJournal?.targetCurrency ?? currency,
          risks: risks.trim().slice(0, 500),
          emotion,
          updatedAt: new Date().toISOString(),
        }
      : null;

    onSave(
      {
        id: txId,
        portfolioId: portfolios && portfolios.length > 0 ? portfolioId : editingTransaction?.portfolioId,
        ticker: ticker.trim().toUpperCase(),
        type,
        quantity: parsedQty,
        price: parsedPrice,
        ...(type === 'SPLIT' ? { splitRatio: parsedQty } : {}),
        date,
        commission: parsedCommission,
        currency,
        notes: notes.trim().slice(0, 300) || undefined,
      },
      journalEntry,
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 id="tx-modal-title" className="text-lg font-semibold">
            {editingTransaction ? 'Editează tranzacția' : 'Adaugă tranzacție'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide formularul"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
          {portfolios && portfolios.length > 0 ? (
            <div>
              <label htmlFor="tx-portfolio" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Portofoliu
              </label>
              <select
                id="tx-portfolio"
                value={portfolioId}
                onChange={(e) => setPortfolioId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {portfolios.map((pf) => (
                  <option key={pf.id} value={pf.id}>
                    {pf.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tx-ticker" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Simbol (Ticker)
              </label>
              <select
                id="tx-ticker"
                value={ticker}
                onChange={(e) => handleTickerChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.ticker} value={c.ticker}>
                    {c.ticker} — {c.name}
                  </option>
                ))}
              </select>
              {errors.ticker ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.ticker}</p> : null}
            </div>

            <div>
              <label htmlFor="tx-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tip operațiune
              </label>
              <select
                id="tx-type"
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as TransactionType)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="BUY">Cumpărare</option>
                <option value="SELL">Vânzare</option>
                <option value="SPLIT">Scindare acțiuni (Split)</option>
                <option value="STOCK_DIVIDEND">Acțiuni gratuite (Dividend în acțiuni)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tx-quantity" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {type === 'SPLIT'
                  ? 'Raport scindare (ex. 4 pentru 4:1)'
                  : type === 'STOCK_DIVIDEND'
                    ? 'Acțiuni gratuite primite'
                    : 'Cantitate (acțiuni)'}
              </label>
              <input
                id="tx-quantity"
                type="number"
                step="any"
                min="0"
                placeholder={type === 'SPLIT' ? 'ex. 4' : 'ex. 10'}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {errors.quantity ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.quantity}</p> : null}
            </div>

            <div>
              <label htmlFor="tx-price" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {type === 'SPLIT' || type === 'STOCK_DIVIDEND'
                  ? 'Preț unitar (0 implicit)'
                  : 'Preț unitar'}
              </label>
              <input
                id="tx-price"
                type="number"
                step="any"
                min="0"
                placeholder={type === 'SPLIT' || type === 'STOCK_DIVIDEND' ? '0' : 'ex. 180.50'}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {errors.price ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.price}</p> : null}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Dată
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {errors.date ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.date}</p> : null}
            </div>

            <div>
              <label htmlFor="tx-commission" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Comision
              </label>
              <input
                id="tx-commission"
                type="number"
                step="any"
                min="0"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {errors.commission ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.commission}</p> : null}
            </div>

            <div>
              <label htmlFor="tx-currency" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monedă
              </label>
              <select
                id="tx-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="RON">RON</option>
              </select>
            </div>
          </div>

          {date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? (() => {
            const fx = describeFxSnapshotAtDate(date);
            return (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                Curs {fx.isHistorical ? 'istoric' : 'spot'} la {formatDateRo(fx.date)}: 1 EUR ={' '}
                {formatNumber(fx.eurToRon, 4)} RON · 1 USD = {formatNumber(fx.usdToRon, 4)} RON · 1 EUR ={' '}
                {formatNumber(fx.eurToUsd, 4)} USD
              </div>
            );
          })() : null}

          <div>
            <label htmlFor="tx-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notițe scurte (opțional)
            </label>
            <input
              id="tx-notes"
              type="text"
              placeholder="ex. Acumulare pe termen lung"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Secțiunea Jurnal de decizie */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <BookText className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Jurnal de decizie
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                · evaluare la 3 / 6 / 12 luni
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="tx-journal-emotion" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Emoția din momentul deciziei
                </label>
                <select
                  id="tx-journal-emotion"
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
                <label htmlFor="tx-journal-target" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Preț țintă ({currency}, opțional)
                </label>
                <input
                  id="tx-journal-target"
                  type="number"
                  step="any"
                  min="0"
                  placeholder="ex. 255.00"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {errors.targetPrice ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.targetPrice}</p>
                ) : null}
              </div>
            </div>

            <div>
              <label htmlFor="tx-journal-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Motivul deciziei (de ce cumpăr sau vând acum?)
              </label>
              <textarea
                id="tx-journal-reason"
                rows={2}
                maxLength={500}
                placeholder="ex. Creștere constantă a fluxului de numerar și evaluare rezonabilă față de media istorică."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="tx-journal-risks" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Riscuri identificate (ce ar putea merge prost?)
              </label>
              <textarea
                id="tx-journal-risks"
                rows={2}
                maxLength={500}
                placeholder="ex. Presiune pe marje din cauza competiției sau dobânzi ridicate."
                value={risks}
                onChange={(e) => setRisks(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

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
              {editingTransaction ? 'Salvează modificările' : 'Adaugă în portofoliu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
