/**
 * Modal pentru importul tranzacțiilor din fișiere CSV sau Excel (XLSX/XLS)
 * exportate de la brokeri (XTB, Trading 212, Interactive Brokers, Tradeville, Revolut, Generic),
 * cu mapare interactivă de coloane și detectare automată a duplicatelor.
 */
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type {
  BrokerId,
  CurrencyCode,
  ImportColumnMapping,
  PortfolioAccount,
  Transaction,
} from '../../types/finance';
import {
  BROKER_PRESETS,
  buildDefaultColumnMapping,
  buildImportCandidates,
  detectBrokerFromHeaders,
  parseCsvText,
  parseSpreadsheetBuffer,
} from '../../utils/brokerImport';
import { formatDateRo, formatMoney, formatNumber } from '../../utils/formatters';

interface BrokerImportModalProps {
  open: boolean;
  existingTransactions: Transaction[];
  portfolios?: PortfolioAccount[];
  defaultPortfolioId?: string;
  onClose: () => void;
  onImportTransactions: (txs: Transaction[]) => void;
}

const MAPPING_FIELDS: Array<{
  key: keyof ImportColumnMapping;
  label: string;
  required?: boolean;
}> = [
  { key: 'date', label: 'Dată execuție', required: true },
  { key: 'ticker', label: 'Simbol (Ticker)', required: true },
  { key: 'type', label: 'Tip (BUY / SELL / SPLIT)', required: true },
  { key: 'quantity', label: 'Cantitate / Raport', required: true },
  { key: 'price', label: 'Preț unitar', required: true },
  { key: 'commission', label: 'Comision' },
  { key: 'currency', label: 'Monedă' },
  { key: 'notes', label: 'Notițe' },
];

export function BrokerImportModal({
  open,
  existingTransactions,
  portfolios,
  defaultPortfolioId,
  onClose,
  onImportTransactions,
}: BrokerImportModalProps) {
  const resolveTargetPortfolio = () => {
    if (defaultPortfolioId && defaultPortfolioId !== 'ALL') return defaultPortfolioId;
    return portfolios?.[0]?.id ?? 'pf-dividende';
  };

  const [targetPortfolioId, setTargetPortfolioId] = useState<string>(resolveTargetPortfolio);
  const [brokerId, setBrokerId] = useState<BrokerId>('tradeville');
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>('USD');
  const [fileName, setFileName] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<ImportColumnMapping>({
    date: '',
    ticker: '',
    type: '',
    quantity: '',
    price: '',
    commission: '',
    currency: '',
    notes: '',
  });
  const [manualSelectionOverrides, setManualSelectionOverrides] = useState<Record<number, boolean>>({});
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setParseError(null);
    setTargetPortfolioId(resolveTargetPortfolio());
  }, [open, defaultPortfolioId]);

  const candidates = useMemo(() => {
    if (rawRows.length === 0) return [];
    const base = buildImportCandidates(rawRows, mapping, {
      brokerId,
      defaultCurrency,
      existingTransactions,
    });
    return base.map((c) => ({
      ...c,
      selected:
        c.transaction === null
          ? false
          : manualSelectionOverrides[c.rowIndex] !== undefined
            ? manualSelectionOverrides[c.rowIndex]
            : c.selected,
    }));
  }, [rawRows, mapping, brokerId, defaultCurrency, existingTransactions, manualSelectionOverrides]);

  const validCandidates = useMemo(
    () => candidates.filter((c) => c.transaction !== null),
    [candidates],
  );
  const duplicateCount = useMemo(
    () => candidates.filter((c) => c.isDuplicate).length,
    [candidates],
  );
  const errorCount = useMemo(
    () => candidates.filter((c) => c.error !== null).length,
    [candidates],
  );
  const selectedTransactions = useMemo(
    () =>
      candidates
        .filter((c) => c.selected && c.transaction !== null)
        .map((c) => ({
          ...(c.transaction as Transaction),
          portfolioId:
            portfolios && portfolios.length > 0
              ? targetPortfolioId
              : (c.transaction as Transaction).portfolioId,
        })),
    [candidates, portfolios, targetPortfolioId],
  );

  if (!open) return null;

  const applyParsedTable = (
    parsedHeaders: string[],
    parsedRows: Record<string, string>[],
    sourceLabel: string,
    forcedBroker?: BrokerId,
  ) => {
    if (parsedHeaders.length === 0 || parsedRows.length === 0) {
      setParseError('Fișierul nu conține coloane și rânduri de tranzacții valide.');
      setHeaders([]);
      setRawRows([]);
      return;
    }
    const detected = forcedBroker ?? detectBrokerFromHeaders(parsedHeaders);
    setBrokerId(detected);
    setDefaultCurrency(BROKER_PRESETS[detected].defaultCurrency);
    setHeaders(parsedHeaders);
    setRawRows(parsedRows);
    setFileName(sourceLabel);
    setMapping(buildDefaultColumnMapping(parsedHeaders, detected));
    setManualSelectionOverrides({});
    setParseError(null);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseSpreadsheetBuffer(buffer, file.name);
      applyParsedTable(parsed.headers, parsed.rows, file.name);
    } catch {
      setParseError(
        'Nu am putut citi fișierul selectat. Verifică dacă este un CSV valid sau Excel (.xlsx/.xls).',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleBrokerChange = (nextBroker: BrokerId) => {
    setBrokerId(nextBroker);
    setDefaultCurrency(BROKER_PRESETS[nextBroker].defaultCurrency);
    if (headers.length > 0) {
      setMapping(buildDefaultColumnMapping(headers, nextBroker));
      setManualSelectionOverrides({});
    }
  };

  const handleLoadSample = (targetBroker: BrokerId) => {
    const preset = BROKER_PRESETS[targetBroker];
    const parsed = parseCsvText(preset.sampleCsv);
    applyParsedTable(
      parsed.headers,
      parsed.rows,
      `Exemplu ${preset.label}.csv`,
      targetBroker,
    );
  };

  const handleImportSubmit = () => {
    if (selectedTransactions.length === 0) return;
    onImportTransactions(selectedTransactions);
    setHeaders([]);
    setRawRows([]);
    setFileName('');
    setManualSelectionOverrides({});
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="broker-import-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 id="broker-import-title" className="text-lg font-semibold">
              Import tranzacții din CSV / Excel
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Suport pentru XTB, Trading 212, Interactive Brokers, Tradeville, Revolut sau CSV/Excel generic, cu mapare de coloane și detectare de duplicate.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide importul"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pasul 1: Selectare broker + încărcare fișier */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <div>
              <label
                htmlFor="import-broker-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Format broker
              </label>
              <select
                id="import-broker-select"
                value={brokerId}
                onChange={(e) => handleBrokerChange(e.target.value as BrokerId)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {Object.values(BROKER_PRESETS).map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {BROKER_PRESETS[brokerId].description}
              </p>
            </div>

            {portfolios && portfolios.length > 0 ? (
              <div>
                <label
                  htmlFor="import-portfolio-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Portofoliu destinație
                </label>
                <select
                  id="import-portfolio-select"
                  value={targetPortfolioId}
                  onChange={(e) => setTargetPortfolioId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {portfolios.map((pf) => (
                    <option key={pf.id} value={pf.id}>
                      {pf.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div>
              <label
                htmlFor="import-default-currency"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Monedă implicită (dacă lipsește coloana)
              </label>
              <select
                id="import-default-currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="RON">RON</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 lg:col-span-7 dark:border-slate-700 dark:bg-slate-800/40">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="h-8 w-8 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {fileName ? `Fișier încărcat: ${fileName}` : 'Încarcă raportul exportat (.csv, .xlsx, .xls)'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Datele sunt procesate exclusiv local în browser înainte de salvare.
                  </div>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white hover:bg-blue-700">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Alege fișier</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,.xls"
                  onChange={(e) => void handleFileChange(e)}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Sau testează imediat cu un șablon de broker:
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {(['tradeville', 'xtb', 'trading212', 'ibkr', 'revolut'] as BrokerId[]).map((bId) => (
                  <button
                    key={bId}
                    type="button"
                    onClick={() => handleLoadSample(bId)}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400"
                  >
                    Exemplu {BROKER_PRESETS[bId].label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {parseError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            {parseError}
          </div>
        ) : null}

        {/* Pasul 2: Mapare coloane */}
        {headers.length > 0 ? (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Mapare coloane ({headers.length} coloane detectate)
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Ajustează corespondența dacă brokerul folosește denumiri personalizate.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {MAPPING_FIELDS.map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`map-${field.key}`}
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    {field.label}
                    {field.required ? ' *' : ''}
                  </label>
                  <select
                    id={`map-${field.key}`}
                    value={mapping[field.key]}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">— Nemapat —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Pasul 3: Previzualizare & Detectare duplicate */}
        {candidates.length > 0 ? (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                <span>
                  Total rânduri: <strong className="font-mono">{candidates.length}</strong>
                </span>
                <span>
                  Valide: <strong className="font-mono text-green-600 dark:text-green-400">{validCandidates.length}</strong>
                </span>
                <span>
                  Duplicate detectate:{' '}
                  <strong className="font-mono text-amber-600 dark:text-amber-400">{duplicateCount}</strong>
                </span>
                {errorCount > 0 ? (
                  <span>
                    Ignorate / erori:{' '}
                    <strong className="font-mono text-slate-500">{errorCount}</strong>
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<number, boolean> = {};
                    for (const c of candidates) {
                      if (c.transaction) next[c.rowIndex] = !c.isDuplicate;
                    }
                    setManualSelectionOverrides(next);
                  }}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Selectează doar tranzacțiile unice
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <th className="px-3 py-2.5">Importă</th>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">Stare</th>
                    <th className="px-3 py-2.5">Dată</th>
                    <th className="px-3 py-2.5">Simbol</th>
                    <th className="px-3 py-2.5">Tip</th>
                    <th className="px-3 py-2.5 text-right">Cantitate</th>
                    <th className="px-3 py-2.5 text-right">Preț</th>
                    <th className="px-3 py-2.5 text-right">Comision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {candidates.map((c) => {
                    const tx = c.transaction;
                    return (
                      <tr
                        key={c.rowIndex}
                        className={
                          c.isDuplicate
                            ? 'bg-amber-50/50 dark:bg-amber-950/20'
                            : c.error
                              ? 'bg-slate-50/60 text-slate-400 dark:bg-slate-800/30'
                              : ''
                        }
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            disabled={!tx}
                            checked={c.selected}
                            aria-label={`Selectează rândul ${c.rowIndex}`}
                            onChange={(e) =>
                              setManualSelectionOverrides((prev) => ({
                                ...prev,
                                [c.rowIndex]: e.target.checked,
                              }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums">{c.rowIndex}</td>
                        <td className="px-3 py-2">
                          {c.error ? (
                            <span className="text-slate-500 dark:text-slate-400">{c.error}</span>
                          ) : c.isDuplicate ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>Duplicat: {c.duplicateReason}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-green-700 dark:text-green-400">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>Pregătit</span>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums">
                          {tx ? formatDateRo(tx.date) : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold">{tx ? tx.ticker : '—'}</td>
                        <td className="px-3 py-2">
                          {tx
                            ? tx.type === 'BUY'
                              ? 'Cumpărare'
                              : tx.type === 'SELL'
                                ? 'Vânzare'
                                : tx.type === 'SPLIT'
                                  ? 'Scindare'
                                  : 'Acțiuni gratuite'
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {tx
                            ? tx.type === 'SPLIT'
                              ? `${formatNumber(tx.splitRatio ?? tx.quantity, (tx.splitRatio ?? tx.quantity) % 1 === 0 ? 0 : 2)}:1`
                              : formatNumber(tx.quantity, tx.quantity % 1 === 0 ? 0 : 4)
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {tx ? formatMoney(tx.price, tx.currency) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {tx ? formatMoney(tx.commission, tx.currency) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Anulează
          </button>
          <button
            type="button"
            disabled={selectedTransactions.length === 0}
            onClick={handleImportSubmit}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Importă {selectedTransactions.length} tranzacții
          </button>
        </div>
      </div>
    </div>
  );
}
