/**
 * Modulul 1: Portofoliu
 * Afișează sumarul KPI, evoluția valorii în timp, alocările pe companii / sectoare / țări,
 * tabelul complet cu pozițiile și istoricul tranzacțiilor cu adăugare / editare / ștergere.
 */
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileJson,
  FileText,
  FolderUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CompanyProfile,
  DecisionJournalEntry,
  PortfolioAccount,
  PortfolioSummary,
  Transaction,
} from '../../types/finance';
import {
  parseAndValidateBackupJson,
  type InvestMindBackupData,
} from '../../utils/backupExport';
import { BENCHMARKS } from '../../data/benchmarks';
import {
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedMoney,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { getHistoricalFxRate } from '../../utils/fxRates';
import { exportPortfolioPdf } from '../../utils/pdfExport';
import { calculatePositionBeta } from '../../utils/portfolioAnalytics';
import {
  buildExportFilename,
  buildPortfolioCsv,
  triggerBlobDownload,
} from '../../utils/portfolioExport';
import { AllocationBarList, InteractiveLineChart } from '../common/Charts';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';
import { BrokerImportModal } from './BrokerImportModal';
import { PortfolioSwitcherBar } from './PortfolioSwitcherBar';
import { TransactionModal } from './TransactionModal';

interface PortfolioViewProps {
  summary: PortfolioSummary;
  transactions: Transaction[];
  companies: CompanyProfile[];
  portfolios?: PortfolioAccount[];
  activePortfolioId?: string;
  onSelectPortfolio?: (id: string) => void;
  onCreatePortfolio?: (name: string, description?: string) => void;
  onRenamePortfolio?: (id: string, name: string) => void;
  onDeletePortfolio?: (id: string) => void;
  dataSource: string;
  lastUpdated: string;
  fromCache: boolean;
  accountEmail?: string | null;
  decisionJournals?: Record<string, DecisionJournalEntry>;
  onAddTransaction: (tx: Transaction, journal?: DecisionJournalEntry | null) => void;
  onImportTransactions?: (txs: Transaction[]) => void;
  onExportFullBackup?: () => string;
  onImportFullBackup?: (backup: InvestMindBackupData) => void;
  onUpdateTransaction: (tx: Transaction, journal?: DecisionJournalEntry | null) => void;
  onDeleteTransaction: (id: string) => void;
  onInspectCompany: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

type AllocationTab = 'company' | 'sector' | 'country' | 'currency' | 'assetType';

export function PortfolioView({
  summary,
  transactions,
  companies,
  portfolios,
  activePortfolioId,
  onSelectPortfolio,
  onCreatePortfolio,
  onRenamePortfolio,
  onDeletePortfolio,
  dataSource,
  lastUpdated,
  fromCache,
  accountEmail,
  decisionJournals = {},
  onAddTransaction,
  onImportTransactions,
  onExportFullBackup,
  onImportFullBackup,
  onUpdateTransaction,
  onDeleteTransaction,
  onInspectCompany,
  onExplain,
}: PortfolioViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [allocationTab, setAllocationTab] = useState<AllocationTab>('company');
  const [activeLedgerTab, setActiveLedgerTab] = useState<'positions' | 'transactions'>('positions');
  const [pdfExporting, setPdfExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportCsv = () => {
    try {
      const csvContent = buildPortfolioCsv(summary, {
        dataSource,
      });
      const filename = buildExportFilename('investmind-portofoliu', 'csv');
      triggerBlobDownload(csvContent, filename, 'text/csv;charset=utf-8');
      setExportNotice({
        type: 'success',
        text: `Fișierul CSV compatibil Excel a fost descărcat: ${filename}`,
      });
    } catch {
      setExportNotice({
        type: 'error',
        text: 'Nu am putut genera fișierul CSV. Te rugăm să reîncerci.',
      });
    }
  };

  const handleExportPdf = async () => {
    setPdfExporting(true);
    setExportNotice(null);
    try {
      const filename = await exportPortfolioPdf(summary, {
        dataSource,
        lastUpdated,
        accountEmail,
      });
      setExportNotice({
        type: 'success',
        text: `Raportul PDF detaliat a fost generat și descărcat: ${filename}`,
      });
    } catch {
      setExportNotice({
        type: 'error',
        text: 'Nu am putut genera raportul PDF. Te rugăm să reîncerci.',
      });
    } finally {
      setPdfExporting(false);
    }
  };

  const handleExportJsonBackup = () => {
    if (!onExportFullBackup) return;
    try {
      const filename = onExportFullBackup();
      setExportNotice({
        type: 'success',
        text: `Backup-ul complet JSON (portofoliu, alerte, jurnal, watchlist, teze și setări fiscale, fără chei API) a fost descărcat: ${filename}`,
      });
    } catch {
      setExportNotice({
        type: 'error',
        text: 'Nu am putut genera backup-ul JSON.',
      });
    }
  };

  const handleRestoreJsonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportFullBackup) return;
    try {
      const rawText = await file.text();
      const parsed = parseAndValidateBackupJson(rawText);
      if (!parsed.ok) {
        setExportNotice({
          type: 'error',
          text: parsed.error,
        });
        return;
      }
      onImportFullBackup(parsed.data);
      setExportNotice({
        type: 'success',
        text: `Backup JSON restaurat și validat: ${parsed.counts.transactions} tranzacții, ${parsed.counts.alerts} alerte, ${parsed.counts.watchlist} watchlist, ${parsed.counts.journals} note jurnal, ${parsed.counts.theses} teze.`,
      });
    } catch {
      setExportNotice({
        type: 'error',
        text: 'Nu s-a putut citi fișierul de backup selectat.',
      });
    }
  };

  const companiesByTicker = useMemo(
    () => Object.fromEntries(companies.map((c) => [c.ticker, c])),
    [companies],
  );

  const filteredPositions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return summary.positions;
    return summary.positions.filter(
      (p) =>
        p.ticker.toLowerCase().includes(q) ||
        p.companyName.toLowerCase().includes(q) ||
        p.sector.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q),
    );
  }, [summary.positions, searchQuery]);

  const sortedTransactions = useMemo(
    () => [...transactions].sort((a, b) => b.date.localeCompare(a.date)),
    [transactions],
  );

  const allocationSlices =
    allocationTab === 'company'
      ? summary.byCompany
      : allocationTab === 'sector'
        ? summary.bySector
        : allocationTab === 'country'
          ? summary.byCountry
          : allocationTab === 'currency'
            ? summary.byCurrency ?? []
            : summary.byAssetType ?? [];

  const historyChartPoints = summary.history.map((h) => ({
    label: formatDateRo(h.date),
    primary: h.value,
    secondary: h.invested,
  }));

  const isProfitPositive = summary.totalProfitLoss >= 0;

  return (
    <div className="space-y-6">
      {/* Antet secțiune + Acțiune principală */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Tablou de bord portofoliu
          </h1>
          <div className="mt-1">
            <SourceAttribution
              source={dataSource}
              lastUpdated={lastUpdated}
              fromCache={fromCache}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={pdfExporting}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>{pdfExporting ? 'Se generează PDF...' : 'Exportă PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span>Exportă CSV</span>
          </button>

          {onExportFullBackup ? (
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileJson className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Backup JSON</span>
            </button>
          ) : null}

          {onImportFullBackup ? (
            <>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleRestoreJsonFile(e)}
                className="hidden"
                aria-label="Selectează fișier backup JSON"
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FolderUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>Restaurează JSON</span>
              </button>
            </>
          ) : null}

          {onImportTransactions ? (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Importă CSV/Excel</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Adaugă tranzacție</span>
          </button>
        </div>
      </div>

      {portfolios && activePortfolioId && onSelectPortfolio ? (
        <PortfolioSwitcherBar
          portfolios={portfolios}
          activePortfolioId={activePortfolioId}
          onSelectPortfolio={onSelectPortfolio}
          onCreatePortfolio={onCreatePortfolio}
          onRenamePortfolio={onRenamePortfolio}
          onDeletePortfolio={onDeletePortfolio}
        />
      ) : null}

      {exportNotice ? (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            exportNotice.type === 'success'
              ? 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          <span>{exportNotice.text}</span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            aria-label="Închide notificarea"
            className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Bandă KPI principală */}
      <section aria-label="Indicatori principali portofoliu" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Valoare totală portofoliu
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatMoney(summary.totalValue, summary.displayCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.positions.length} poziții active
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Capital investit (curs istoric la tranzacții)
            </p>
            <ExplanationTrigger
              termId="fxHistoricalVsSpot"
              label="Capital investit și impact valutar"
              valueText={formatMoney(summary.totalInvested, summary.displayCurrency)}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatMoney(summary.totalInvested, summary.displayCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {transactions.length} tranzacții
            {summary.totalFxImpactDisplay !== undefined && Math.abs(summary.totalFxImpactDisplay) >= 1
              ? ` · efect valutar vs. spot: ${formatSignedMoney(summary.totalFxImpactDisplay, summary.displayCurrency)}`
              : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Profit / Pierdere nerealizat
            </p>
            <ExplanationTrigger
              termId="totalReturn"
              label="Profit și randament total"
              valueText={formatPercent(summary.totalProfitLossPercent, 2, true)}
              onExplain={onExplain}
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                isProfitPositive
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatSignedMoney(summary.totalProfitLoss, summary.displayCurrency)}
            </span>
          </div>
          <p
            className={`mt-1 inline-flex items-center gap-1 font-mono text-xs font-medium tabular-nums ${
              isProfitPositive
                ? 'text-green-600 dark:text-green-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {isProfitPositive ? (
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{formatPercent(summary.totalProfitLossPercent, 2, true)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Venit anual estimat din dividende
            </p>
            <ExplanationTrigger
              termId="yieldOnCost"
              label="Randament dividend și Yield on Cost (YoC)"
              valueText={formatPercent(summary.portfolioYieldOnCost ?? summary.portfolioDividendYield)}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {formatMoney(summary.estimatedAnnualDividend, summary.displayCurrency)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Yield: {formatPercent(summary.portfolioDividendYield)} · YoC: {formatPercent(summary.portfolioYieldOnCost ?? 0)}
          </p>
        </div>
      </section>

      {/* Grafice: Evoluție portofoliu + Alocări */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Evoluția valorii portofoliului în timp
                </h2>
                <ExplanationTrigger
                  termId="portfolioHistoryChart"
                  label="Graficul evoluției portofoliului"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Valoare de piață vs. capital investit (ultimele 12 luni)
              </p>
            </div>
          </div>
          <InteractiveLineChart
            points={historyChartPoints}
            currency={summary.displayCurrency}
            primaryLabel="Valoare portofoliu"
            secondaryLabel="Capital investit"
            emptyText="Adaugă cel puțin o tranzacție pentru a vizualiza evoluția portofoliului."
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Alocare portofoliu
              </h2>
              <ExplanationTrigger
                termId="allocationChart"
                label="Graficul de alocare a portofoliului"
                onExplain={onExplain}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'company', label: 'Companii' },
                  { id: 'sector', label: 'Sectoare' },
                  { id: 'country', label: 'Țări' },
                  { id: 'currency', label: 'Monede' },
                  { id: 'assetType', label: 'Tip activ' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAllocationTab(tab.id)}
                  className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    allocationTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <AllocationBarList slices={allocationSlices} currency={summary.displayCurrency} />
        </div>
      </section>

      {/* Tabel Poziții / Istoric Tranzacții */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setActiveLedgerTab('positions')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeLedgerTab === 'positions'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Poziții curente ({summary.positions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveLedgerTab('transactions')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeLedgerTab === 'transactions'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Istoric tranzacții ({transactions.length})
            </button>
          </div>

          {activeLedgerTab === 'positions' ? (
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Caută simbol, sector sau țară..."
                aria-label="Filtrează pozițiile"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          ) : null}
        </div>

        {summary.positions.length === 0 && activeLedgerTab === 'positions' ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Portofoliul tău este gol momentan.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Adaugă prima tranzacție pentru a calcula prețul mediu, alocarea și dividendele estimate.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setModalOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Adaugă prima tranzacție</span>
            </button>
          </div>
        ) : activeLedgerTab === 'positions' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3">Companie</th>
                  <th className="px-4 py-3 text-right">Cantitate</th>
                  <th className="px-4 py-3 text-right">Preț mediu</th>
                  <th className="px-4 py-3 text-right">Preț curent</th>
                  <th className="px-4 py-3 text-right">
                    <span className="inline-flex items-center justify-end gap-1">
                      <span>Beta (β)</span>
                      <ExplanationTrigger
                        termId="beta"
                        label="Beta față de S&P 500"
                        onExplain={onExplain}
                      />
                    </span>
                  </th>
                  <th className="px-4 py-3 text-right">Valoare ({summary.displayCurrency})</th>
                  <th className="px-4 py-3 text-right">Profit / Pierdere</th>
                  <th className="px-5 py-3 text-right">Pondere</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredPositions.map((pos) => {
                  const gain = pos.profitLossDisplay >= 0;
                  const positionBeta = calculatePositionBeta(
                    companiesByTicker[pos.ticker],
                    BENCHMARKS.SP500,
                  );
                  const betaProfile =
                    positionBeta === null
                      ? null
                      : positionBeta < 0.85
                        ? {
                            label: 'Defensivă',
                            className: 'text-emerald-600 dark:text-emerald-400',
                          }
                        : positionBeta <= 1.15
                          ? {
                              label: 'Neutră',
                              className: 'text-slate-500 dark:text-slate-400',
                            }
                          : {
                              label: 'Agresivă',
                              className: 'text-amber-600 dark:text-amber-400',
                            };
                  return (
                    <tr
                      key={pos.ticker}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => onInspectCompany(pos.ticker)}
                          className="group text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                        >
                          <div className="font-mono text-sm font-semibold text-blue-600 group-hover:underline dark:text-blue-400">
                            {pos.ticker}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {pos.companyName} · {pos.sector} · {pos.assetType ?? 'Acțiune'}
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatNumber(pos.quantity, pos.quantity % 1 === 0 ? 0 : 2)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMoney(pos.avgBuyPriceNative, pos.nativeCurrency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(pos.currentPriceNative, pos.nativeCurrency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {positionBeta !== null && betaProfile ? (
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatNumber(positionBeta, 2)}
                            </div>
                            <div className={`font-sans text-[11px] font-medium ${betaProfile.className}`}>
                              {betaProfile.label}
                            </div>
                          </div>
                        ) : (
                          <span className="font-sans text-xs text-slate-400 dark:text-slate-500">
                            {UNAVAILABLE_LABEL}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(pos.marketValueDisplay, summary.displayCurrency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        <div
                          className={`font-semibold ${
                            gain
                              ? 'text-green-600 dark:text-green-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatSignedMoney(pos.profitLossDisplay, summary.displayCurrency)}
                        </div>
                        <div
                          className={`text-xs ${
                            gain
                              ? 'text-green-600 dark:text-green-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatPercent(pos.profitLossPercent, 2, true)}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <div>{formatNumber(pos.weightPercent, 1)}%</div>
                        {pos.yieldOnCostPercent !== undefined && pos.yieldOnCostPercent > 0 ? (
                          <div className="text-[11px] text-blue-600 dark:text-blue-400">
                            YoC {formatPercent(pos.yieldOnCostPercent, 1)}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {sortedTransactions.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Nu există tranzacții salvate.
              </p>
            ) : (
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-5 py-3">Dată</th>
                    <th className="px-4 py-3">Simbol</th>
                    <th className="px-4 py-3">Tip</th>
                    <th className="px-4 py-3 text-right">Cantitate</th>
                    <th className="px-4 py-3 text-right">Preț</th>
                    <th className="px-4 py-3 text-right">Comision</th>
                    <th className="px-4 py-3 text-right">Curs la dată</th>
                    <th className="px-5 py-3 text-right">Acțiuni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {sortedTransactions.map((tx) => {
                    const histRate = getHistoricalFxRate(
                      tx.currency,
                      summary.displayCurrency,
                      tx.date,
                    );
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {formatDateRo(tx.date)}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          <div>{tx.ticker}</div>
                          {portfolios && portfolios.length > 0 ? (
                            <div className="font-sans text-[10px] font-normal text-slate-500 dark:text-slate-400">
                              {portfolios.find((p) => p.id === (tx.portfolioId || 'pf-dividende'))?.name ?? 'Portofoliu'}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                          {tx.type === 'BUY'
                            ? 'Cumpărare'
                            : tx.type === 'SELL'
                              ? 'Vânzare'
                              : tx.type === 'SPLIT'
                                ? 'Scindare'
                                : 'Acțiuni gratuite'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {tx.type === 'SPLIT'
                            ? `${formatNumber(tx.splitRatio ?? tx.quantity, (tx.splitRatio ?? tx.quantity) % 1 === 0 ? 0 : 2)}:1`
                            : formatNumber(tx.quantity, tx.quantity % 1 === 0 ? 0 : 2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {tx.type === 'SPLIT'
                            ? '—'
                            : formatMoney(tx.price, tx.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatMoney(tx.commission, tx.currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {tx.currency === summary.displayCurrency
                            ? '1:1'
                            : `1 ${tx.currency} = ${formatNumber(histRate, 4)} ${summary.displayCurrency}`}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTx(tx);
                                setModalOpen(true);
                              }}
                              aria-label={`Editează tranzacția ${tx.ticker} din ${tx.date}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx.id)}
                              aria-label={`Șterge tranzacția ${tx.ticker} din ${tx.date}`}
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
            )}
          </div>
        )}
      </section>

      <TransactionModal
        open={modalOpen}
        editingTransaction={editingTx}
        initialJournal={editingTx ? decisionJournals[editingTx.id] ?? null : null}
        companies={companies}
        portfolios={portfolios}
        defaultPortfolioId={activePortfolioId}
        onClose={() => setModalOpen(false)}
        onSave={(tx, journal) => {
          if (editingTx) onUpdateTransaction(tx, journal);
          else onAddTransaction(tx, journal);
        }}
      />

      {onImportTransactions ? (
        <BrokerImportModal
          open={importModalOpen}
          existingTransactions={transactions}
          portfolios={portfolios}
          defaultPortfolioId={activePortfolioId}
          onClose={() => setImportModalOpen(false)}
          onImportTransactions={(imported) => {
            onImportTransactions(imported);
            setActiveLedgerTab('transactions');
            setExportNotice({
              type: 'success',
              text: `Au fost importate ${imported.length} tranzacții noi în portofoliu (cu curs istoric aplicat la data fiecărei tranzacții).`,
            });
          }}
        />
      ) : null}
    </div>
  );
}
