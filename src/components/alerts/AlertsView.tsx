/**
 * Modulul de Alerte pentru Prețuri:
 * - Setare praguri (prețul scade sub X / crește peste Y) cu monedă configurabilă
 * - Evaluare live față de cotațiile companiilor
 * - Notificări directe în interfață cu confirmare, activare/dezactivare, editare și ștergere
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CompanyProfile,
  CurrencyCode,
  EvaluatedPriceAlert,
  PriceAlert,
  PriceAlertCondition,
} from '../../types/finance';
import { formatDateRo, formatMoney, formatNumber, formatPercent, UNAVAILABLE_LABEL } from '../../utils/formatters';
import {
  ALERT_CONDITION_META,
  formatAlertConditionTargetRo,
  validatePriceAlertInput,
} from '../../utils/priceAlerts';

interface AlertsViewProps {
  evaluatedAlerts: EvaluatedPriceAlert[];
  companies: CompanyProfile[];
  preselectedTicker?: string | null;
  onClearPreselectedTicker?: () => void;
  onAddAlert: (alert: PriceAlert) => void;
  onUpdateAlert: (alert: PriceAlert) => void;
  onDeleteAlert: (id: string) => void;
  onAcknowledgeAlert: (id: string) => void;
  onInspectCompany: (ticker: string) => void;
}

type FilterMode = 'all' | 'triggered' | 'active' | 'inactive';

export function AlertsView({
  evaluatedAlerts,
  companies,
  preselectedTicker,
  onClearPreselectedTicker,
  onAddAlert,
  onUpdateAlert,
  onDeleteAlert,
  onAcknowledgeAlert,
  onInspectCompany,
}: AlertsViewProps) {
  const defaultCompany = companies[0];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ticker, setTicker] = useState<string>(defaultCompany?.ticker ?? 'AAPL');
  const [condition, setCondition] = useState<PriceAlertCondition>('BELOW');
  const [targetPrice, setTargetPrice] = useState<string>(
    defaultCompany ? String(Number((defaultCompany.currentPrice * 0.95).toFixed(2))) : '200',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCompany?.currency ?? 'USD');
  const [note, setNote] = useState<string>('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  useEffect(() => {
    if (!preselectedTicker) return;
    const match = companies.find((c) => c.ticker === preselectedTicker);
    setEditingId(null);
    setTicker(preselectedTicker);
    if (match) {
      setCurrency(match.currency);
      setTargetPrice(String(Number((match.currentPrice * 0.95).toFixed(2))));
    }
    onClearPreselectedTicker?.();
  }, [preselectedTicker, companies, onClearPreselectedTicker]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.ticker === ticker.trim().toUpperCase()),
    [companies, ticker],
  );

  const triggeredAlerts = useMemo(
    () => evaluatedAlerts.filter((e) => e.isTriggered),
    [evaluatedAlerts],
  );

  const unreadAlerts = useMemo(
    () => evaluatedAlerts.filter((e) => e.isUnreadNotification),
    [evaluatedAlerts],
  );

  const filteredAlerts = useMemo(() => {
    switch (filterMode) {
      case 'triggered':
        return evaluatedAlerts.filter((e) => e.isTriggered);
      case 'active':
        return evaluatedAlerts.filter((e) => e.alert.active);
      case 'inactive':
        return evaluatedAlerts.filter((e) => !e.alert.active);
      default:
        return evaluatedAlerts;
    }
  }, [evaluatedAlerts, filterMode]);

  const resetForm = (nextTicker?: string) => {
    const sym = nextTicker ?? defaultCompany?.ticker ?? 'AAPL';
    const comp = companies.find((c) => c.ticker === sym);
    setEditingId(null);
    setTicker(sym);
    setCondition('BELOW');
    setCurrency(comp?.currency ?? 'USD');
    setTargetPrice(comp ? String(Number((comp.currentPrice * 0.95).toFixed(2))) : '100');
    setNote('');
    setFormErrors({});
  };

  const handleConditionChange = (nextCond: PriceAlertCondition) => {
    setCondition(nextCond);
    if (!editingId) {
      const comp = companies.find((c) => c.ticker === ticker.trim().toUpperCase());
      if (nextCond === 'BELOW' && comp) {
        setTargetPrice(String(Number((comp.currentPrice * 0.95).toFixed(2))));
      } else if (nextCond === 'ABOVE' && comp) {
        setTargetPrice(String(Number((comp.currentPrice * 1.05).toFixed(2))));
      } else {
        setTargetPrice(String(ALERT_CONDITION_META[nextCond].defaultTarget));
      }
    }
  };

  const handleTickerChange = (nextSymbol: string) => {
    const clean = nextSymbol.toUpperCase();
    setTicker(clean);
    const comp = companies.find((c) => c.ticker === clean);
    if (comp && !editingId) {
      setCurrency(comp.currency);
      if (condition === 'BELOW' || condition === 'ABOVE') {
        setTargetPrice(
          String(
            Number(
              (comp.currentPrice * (condition === 'BELOW' ? 0.95 : 1.05)).toFixed(2),
            ),
          ),
        );
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(targetPrice);
    const validation = validatePriceAlertInput({
      ticker,
      condition,
      targetPrice: parsedPrice,
      currency,
    });
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }

    const existing = editingId
      ? evaluatedAlerts.find((item) => item.alert.id === editingId)?.alert
      : undefined;

    const payload: PriceAlert = {
      id: existing?.id ?? `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticker: ticker.trim().toUpperCase(),
      condition,
      targetPrice: parsedPrice,
      currency,
      active: existing ? existing.active : true,
      note: note.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      acknowledgedAt: null, // re-armează notificarea dacă s-a modificat pragul
    };

    if (editingId) {
      onUpdateAlert(payload);
    } else {
      onAddAlert(payload);
    }
    resetForm(payload.ticker);
  };

  return (
    <div className="space-y-6">
      {/* Antet */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Alerte inteligente portofoliu și piață
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Monitorizează praguri de preț, variații zilnice mari, dividende anunțate, rapoarte financiare apropiate și abateri de la alocarea țintă.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums dark:text-slate-300">
          <span>
            Active: <strong className="font-mono text-slate-900 dark:text-slate-100">{evaluatedAlerts.filter((a) => a.alert.active).length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Declanșate:{' '}
            <strong className="font-mono text-amber-600 dark:text-amber-400">
              {triggeredAlerts.length}
            </strong>
          </span>
        </div>
      </div>

      {/* Notificări declanșate active */}
      {triggeredAlerts.length > 0 ? (
        <section
          aria-label="Notificări alerte de preț declanșate"
          className="rounded-xl border border-amber-300 bg-amber-50/80 p-5 dark:border-amber-800/70 dark:bg-amber-950/30"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                Notificări declanșate ({triggeredAlerts.length})
              </h2>
            </div>
            {unreadAlerts.length > 0 ? (
              <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                {unreadAlerts.length} neconfirmate
              </span>
            ) : null}
          </div>

          <div className="divide-y divide-amber-200/80 dark:divide-amber-800/50">
            {triggeredAlerts.map((item) => {
              const { alert } = item;
              return (
                <div
                  key={alert.id}
                  className="flex flex-col justify-between gap-3 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <button
                        type="button"
                        onClick={() => onInspectCompany(alert.ticker)}
                        className="font-mono font-bold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        {alert.ticker}
                      </button>
                      <span className="text-slate-700 dark:text-slate-300">{item.companyName}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-medium text-amber-900 dark:text-amber-200">
                        {formatAlertConditionTargetRo(alert)}
                      </span>
                    </div>
                    <p className="font-mono text-xs tabular-nums text-amber-900/80 dark:text-amber-200/80">
                      {item.triggerSummaryRo || `Valoare curentă: ${item.currentMetricDisplay}`}
                      {alert.note ? ` · ${alert.note}` : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {item.isUnreadNotification ? (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Confirmă</span>
                      </button>
                    ) : (
                      <span className="text-xs text-amber-800/80 dark:text-amber-300/80">
                        Confirmată
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onUpdateAlert({ ...alert, active: false })}
                      className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                    >
                      Oprește
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Formular creare / editare alertă + Lista configurată */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingId ? 'Editează alertă de preț' : 'Configurează o alertă nouă'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Primești notificare imediat ce prețul curent atinge sau depășește pragul stabilit.
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="alert-ticker-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Simbol bursier (Ticker)
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="alert-ticker-input"
                  list="alert-company-tickers"
                  type="text"
                  value={ticker}
                  onChange={(e) => handleTickerChange(e.target.value)}
                  placeholder="ex. AAPL, TLV.RO"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <datalist id="alert-company-tickers">
                  {companies.map((c) => (
                    <option key={c.ticker} value={c.ticker}>
                      {c.name}
                    </option>
                  ))}
                </datalist>
              </div>
              {selectedCompany ? (
                <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Preț curent {selectedCompany.ticker}:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatMoney(selectedCompany.currentPrice, selectedCompany.currency)}
                  </strong>
                </p>
              ) : null}
              {formErrors.ticker ? (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.ticker}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="alert-condition-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Tip alertă / condiție
              </label>
              <select
                id="alert-condition-select"
                value={condition}
                onChange={(e) => handleConditionChange(e.target.value as PriceAlertCondition)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {(Object.keys(ALERT_CONDITION_META) as PriceAlertCondition[]).map((condKey) => (
                  <option key={condKey} value={condKey}>
                    {ALERT_CONDITION_META[condKey].label}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const condMeta = ALERT_CONDITION_META[condition];
              const isPriceCondition = condition === 'BELOW' || condition === 'ABOVE';
              const isDaysCondition =
                condition === 'DIVIDEND_ANNOUNCED' || condition === 'EARNINGS_UPCOMING';
              return (
                <div className="grid grid-cols-3 gap-2">
                  <div className={isPriceCondition ? 'col-span-2' : 'col-span-3'}>
                    <label
                      htmlFor="alert-price-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {condMeta.targetLabel}
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="alert-price-input"
                        type="number"
                        step={isDaysCondition ? '1' : '0.01'}
                        min={isDaysCondition ? '1' : '0.01'}
                        max={condMeta.maxTarget}
                        value={targetPrice}
                        onChange={(e) => setTargetPrice(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      {!isPriceCondition && condMeta.unitSuffix ? (
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {condMeta.unitSuffix}
                        </span>
                      ) : null}
                    </div>
                    {formErrors.targetPrice ? (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                        {formErrors.targetPrice}
                      </p>
                    ) : null}
                  </div>

                  {isPriceCondition ? (
                    <div>
                      <label
                        htmlFor="alert-currency-select"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Monedă
                      </label>
                      <select
                        id="alert-currency-select"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="RON">RON</option>
                      </select>
                    </div>
                  ) : null}
                </div>
              );
            })()}

            <div>
              <label
                htmlFor="alert-note-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Notiță (opțional)
              </label>
              <input
                id="alert-note-input"
                type="text"
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="ex. Zonă de cumpărare treptată..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{editingId ? 'Salvează modificările' : 'Adaugă alertă'}</span>
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => resetForm()}
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Anulează
                </button>
              ) : null}
            </div>
          </form>
        </section>

        {/* Tabel alerte configurate */}
        <section className="rounded-xl border border-slate-200 bg-white xl:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Alerte configurate ({filteredAlerts.length})
            </h2>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'Toate' },
                  { id: 'triggered', label: 'Declanșate' },
                  { id: 'active', label: 'Active' },
                  { id: 'inactive', label: 'Oprite' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    filterMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Nu există alerte în această categorie.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Folosește formularul alăturat pentru a urmări un prag de preț pentru orice companie.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-3 pr-2 pl-4">Companie</th>
                    <th className="px-2.5 py-3">Condiție & prag</th>
                    <th className="px-2.5 py-3 text-right">Situație curentă</th>
                    <th className="px-2.5 py-3 text-right">Diferență</th>
                    <th className="px-2.5 py-3">Stare</th>
                    <th className="py-3 pr-4 pl-2 text-right">Acțiuni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredAlerts.map((item) => {
                    const { alert } = item;
                    const isPriceCond = alert.condition === 'BELOW' || alert.condition === 'ABOVE';
                    const statusText = !alert.active
                      ? 'Oprită'
                      : item.isTriggered
                        ? 'Declanșată'
                        : 'Monitorizare';
                    const statusColor = !alert.active
                      ? 'text-slate-400 dark:text-slate-500'
                      : item.isTriggered
                        ? 'text-amber-700 font-semibold dark:text-amber-400'
                        : 'text-blue-700 dark:text-blue-400';

                    const formattedDiff = (() => {
                      if (item.distancePercent === null) return UNAVAILABLE_LABEL;
                      if (isPriceCond) return formatPercent(item.distancePercent, 1, true);
                      if (alert.condition === 'DAILY_CHANGE' || alert.condition === 'ALLOCATION_DRIFT') {
                        return `${item.distancePercent >= 0 ? '+' : ''}${formatNumber(item.distancePercent, 1)} pp`;
                      }
                      return `${item.distancePercent >= 0 ? '+' : ''}${Math.round(item.distancePercent)} z`;
                    })();

                    return (
                      <tr
                        key={alert.id}
                        className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 pr-2 pl-4">
                          <button
                            type="button"
                            onClick={() => onInspectCompany(alert.ticker)}
                            className="text-left hover:underline"
                          >
                            <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                              {alert.ticker}
                            </div>
                            <div className="max-w-[155px] truncate text-xs text-slate-500 dark:text-slate-400">
                              {item.companyName}
                            </div>
                          </button>
                          {alert.note ? (
                            <p className="mt-0.5 max-w-[155px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {alert.note}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-2.5 py-3">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {ALERT_CONDITION_META[alert.condition]?.shortLabel ?? alert.condition}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                            {formatAlertConditionTargetRo(alert)}
                          </div>
                        </td>
                        <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {item.currentMetricDisplay || UNAVAILABLE_LABEL}
                        </td>
                        <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-400">
                          {formattedDiff}
                        </td>
                        <td className={`px-2.5 py-3 text-xs whitespace-nowrap ${statusColor}`}>
                          {statusText}
                        </td>
                        <td className="py-3 pr-4 pl-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateAlert({
                                  ...alert,
                                  active: !alert.active,
                                  acknowledgedAt: !alert.active ? null : alert.acknowledgedAt,
                                })
                              }
                              aria-label={
                                alert.active
                                  ? `Dezactivează alerta ${alert.ticker}`
                                  : `Activează alerta ${alert.ticker}`
                              }
                              title={alert.active ? 'Oprește alerta' : 'Reactivează alerta'}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              {alert.active ? (
                                <Bell className="h-3.5 w-3.5" />
                              ) : (
                                <BellOff className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(alert.id);
                                setTicker(alert.ticker);
                                setCondition(alert.condition);
                                setTargetPrice(String(alert.targetPrice));
                                setCurrency(alert.currency);
                                setNote(alert.note ?? '');
                                setFormErrors({});
                              }}
                              aria-label={`Editează alerta ${alert.ticker}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteAlert(alert.id)}
                              aria-label={`Șterge alerta ${alert.ticker}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
