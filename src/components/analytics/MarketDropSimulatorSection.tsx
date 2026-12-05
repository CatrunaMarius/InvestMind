/**
 * Simulator de stres pentru scădere ipotetică a pieței (AnalyticsView):
 * Permite simularea unor corecții de piață (-10%, -20%, -30% sau personalizate)
 * și evidențiază impactul asupra valorii portofoliului și a alocării de numerar (cash %).
 */
import { useMemo, useState } from 'react';
import { HelpCircle, ShieldAlert, TrendingDown } from 'lucide-react';
import type {
  BenchmarkDefinition,
  CompanyProfile,
  MarketDropShockMode,
  PortfolioSummary,
} from '../../types/finance';
import { formatMoney, formatNumber, formatPercent, UNAVAILABLE_LABEL } from '../../utils/formatters';
import { simulateMarketDropScenario } from '../../utils/portfolioAnalytics';

interface MarketDropSimulatorSectionProps {
  summary: PortfolioSummary;
  companiesByTicker: Record<string, CompanyProfile>;
  benchmark: BenchmarkDefinition;
  onInspectCompany: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

const DROP_PRESETS = [-10, -20, -30, -40, -50];

export function MarketDropSimulatorSection({
  summary,
  companiesByTicker,
  benchmark,
  onInspectCompany,
  onExplain,
}: MarketDropSimulatorSectionProps) {
  const [dropMagnitude, setDropMagnitude] = useState<number>(20);
  const [cashBalanceInput, setCashBalanceInput] = useState<string>(() =>
    summary.totalValue > 0 ? '2500' : '0',
  );
  const [shockMode, setShockMode] = useState<MarketDropShockMode>('uniform');

  const currentCashDisplay = useMemo(() => {
    const parsed = Number(cashBalanceInput);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [cashBalanceInput]);

  const simulation = useMemo(
    () =>
      simulateMarketDropScenario({
        summary,
        companiesByTicker,
        dropPercent: -dropMagnitude,
        currentCashDisplay,
        shockMode,
        benchmark,
      }),
    [summary, companiesByTicker, dropMagnitude, currentCashDisplay, shockMode, benchmark],
  );

  const totalWealthBeforeSafe = Math.max(1, simulation.before.totalWealthValue);
  const afterBarWidthPercent = Math.max(
    0,
    Math.min(100, (simulation.after.totalWealthValue / totalWealthBeforeSafe) * 100),
  );

  const handleSetCashRatio = (ratioOfInvested: number) => {
    if (ratioOfInvested <= 0 || summary.totalValue <= 0) {
      setCashBalanceInput('0');
      return;
    }
    const val = Math.round(summary.totalValue * ratioOfInvested);
    setCashBalanceInput(String(val));
  };

  return (
    <section
      aria-label="Simulator scădere ipotetică de piață"
      data-testid="market-drop-simulator"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Antet */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
        <div>
          <div className="flex items-center gap-1.5">
            <TrendingDown
              className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Simulator scădere de piață (Stress Test)
            </h2>
            {onExplain ? (
              <button
                type="button"
                onClick={() =>
                  onExplain(
                    'maxDrawdown',
                    `${formatPercent(simulation.dropPercent, 0)}`,
                  )
                }
                aria-label="Explicație pentru drawdown și simulare scădere de piață"
                className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-blue-950/60 dark:hover:text-blue-400"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Testează cum ar reacționa valoarea totală a portofoliului și ponderea de numerar (cash %) la corecții ipotetice ale pieței.
          </p>
        </div>

        {/* Toggle mod șoc */}
        <div
          role="group"
          aria-label="Mod de aplicare a scăderii"
          className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setShockMode('uniform')}
            aria-pressed={shockMode === 'uniform'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              shockMode === 'uniform'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Șoc uniform
          </button>
          <button
            type="button"
            onClick={() => setShockMode('beta_adjusted')}
            aria-pressed={shockMode === 'beta_adjusted'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              shockMode === 'beta_adjusted'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Ajustat cu Beta (1A)
          </button>
        </div>
      </div>

      {/* Panou controale */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-lg border border-slate-200 p-4 lg:col-span-6 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="market-drop-percent-input"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Scădere ipotetică a pieței (%)
            </label>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">-</span>
              <input
                id="market-drop-percent-input"
                type="number"
                min="0"
                max="95"
                step="1"
                value={dropMagnitude}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(95, Math.abs(Number(e.target.value) || 0)));
                  setDropMagnitude(val);
                }}
                className="w-20 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-right font-mono text-sm font-semibold tabular-nums text-rose-600 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400"
              />
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">%</span>
            </div>
          </div>

          <input
            type="range"
            min="0"
            max="70"
            step="1"
            aria-label="Slider scădere ipotetică a pieței"
            value={Math.min(70, dropMagnitude)}
            onChange={(e) => setDropMagnitude(Number(e.target.value) || 0)}
            className="w-full accent-rose-600"
          />

          <div className="flex flex-wrap items-center gap-2">
            {DROP_PRESETS.map((preset) => {
              const mag = Math.abs(preset);
              const isActive = dropMagnitude === mag;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDropMagnitude(mag)}
                  aria-pressed={isActive}
                  className={`min-h-[40px] shrink-0 rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                    isActive
                      ? 'border-rose-600 bg-rose-600 text-white dark:border-rose-500 dark:bg-rose-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset}%
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-slate-200 p-4 lg:col-span-6 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="stress-cash-input"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Rezervă curentă de numerar / cash ({summary.displayCurrency})
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              Active risc: {formatMoney(simulation.before.investedValue, summary.displayCurrency, 0)}
            </span>
          </div>

          <input
            id="stress-cash-input"
            type="number"
            min="0"
            step="100"
            value={cashBalanceInput}
            onChange={(e) => setCashBalanceInput(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSetCashRatio(0)}
              className="min-h-[36px] shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Fără cash (0)
            </button>
            <button
              type="button"
              onClick={() => handleSetCashRatio(0.1)}
              className="min-h-[36px] shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              10% din investiții
            </button>
            <button
              type="button"
              onClick={() => handleSetCashRatio(0.25)}
              className="min-h-[36px] shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              25% din investiții
            </button>
          </div>
        </div>
      </div>

      {summary.positions.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Nu există poziții active în portofoliu pentru a simula o scădere a pieței.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adaugă tranzacții în portofoliu pentru a testa impactul asupra valorii și alocării de cash.
          </p>
        </div>
      ) : (
        <>
          {/* 4 Carduri de impact */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Valoare investiții (după {formatPercent(simulation.dropPercent, 0)})
              </span>
              <div
                data-testid="stress-invested-after"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatMoney(simulation.after.investedValue, summary.displayCurrency)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-rose-600 dark:text-rose-400">
                {formatMoney(simulation.investedLossValue, summary.displayCurrency)} (
                {formatPercent(simulation.investedDropPercent, 1)})
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Portofoliu total (investiții + cash)
              </span>
              <div
                data-testid="stress-total-after"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400"
              >
                {formatMoney(simulation.after.totalWealthValue, summary.displayCurrency)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Inițial: {formatMoney(simulation.before.totalWealthValue, summary.displayCurrency)} (
                {formatPercent(simulation.totalWealthDropPercent, 1)})
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Alocare numerar / Cash (%)
              </span>
              <div
                data-testid="stress-cash-allocation"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
              >
                {formatPercent(simulation.before.cashAllocationPercent, 1)} →{' '}
                {formatPercent(simulation.after.cashAllocationPercent, 1)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {simulation.cashAllocationDeltaPp >= 0 ? '+' : ''}
                {formatNumber(simulation.cashAllocationDeltaPp, 1)} pp pondere cash
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Pondere acțiuni / ETF (%)
              </span>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatPercent(simulation.before.equityAllocationPercent, 1)} →{' '}
                {formatPercent(simulation.after.equityAllocationPercent, 1)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Cash fix: {formatMoney(simulation.after.cashValue, summary.displayCurrency)}
              </div>
            </div>
          </div>

          {/* Comparație vizuală structură portofoliu Înainte vs. După */}
          <div className="mt-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Comparație vizuală: Valoare totală &amp; Alocare Acțiuni vs. Numerar
              </span>
              <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                  Acțiuni &amp; ETF-uri
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
                  Numerar (Cash)
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {/* Înainte */}
              <div>
                <div className="mb-1 flex flex-col gap-0.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Portofoliu curent (Înainte)
                  </span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatMoney(simulation.before.totalWealthValue, summary.displayCurrency)} ·{' '}
                    {formatPercent(simulation.before.equityAllocationPercent, 1)} investiții /{' '}
                    {formatPercent(simulation.before.cashAllocationPercent, 1)} cash
                  </span>
                </div>
                <div className="flex h-6 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${simulation.before.equityAllocationPercent}%` }}
                  />
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${simulation.before.cashAllocationPercent}%` }}
                  />
                </div>
              </div>

              {/* După scădere */}
              <div>
                <div className="mb-1 flex flex-col gap-0.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <span className="font-medium text-rose-700 dark:text-rose-400">
                    Scenariu după scădere ({formatPercent(simulation.dropPercent, 0)})
                  </span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatMoney(simulation.after.totalWealthValue, summary.displayCurrency)} ·{' '}
                    {formatPercent(simulation.after.equityAllocationPercent, 1)} investiții /{' '}
                    {formatPercent(simulation.after.cashAllocationPercent, 1)} cash
                  </span>
                </div>
                <div className="h-6 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                  <div
                    className="flex h-full overflow-hidden transition-all"
                    style={{ width: `${afterBarWidthPercent}%` }}
                  >
                    <div
                      className="h-full bg-blue-500/90 transition-all"
                      style={{ width: `${simulation.after.equityAllocationPercent}%` }}
                    />
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${simulation.after.cashAllocationPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tabel impact pe poziții */}
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-3 py-2.5 font-medium">Poziție</th>
                  <th className="px-2 py-2.5 text-right font-medium">
                    {shockMode === 'beta_adjusted' ? `Beta (${benchmark.name})` : 'Beta'}
                  </th>
                  <th className="px-2 py-2.5 text-right font-medium">Șoc aplicat</th>
                  <th className="px-2 py-2.5 text-right font-medium">Valoare inițială</th>
                  <th className="px-2 py-2.5 text-right font-medium">Valoare după scădere</th>
                  <th className="px-2 py-2.5 text-right font-medium">Impact</th>
                  <th className="px-3 py-2.5 text-right font-medium">Pondere investiții</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {simulation.positions.map((pos) => (
                  <tr
                    key={pos.ticker}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onInspectCompany(pos.ticker)}
                        className="text-left hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:text-blue-400"
                      >
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {pos.ticker}
                        </span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          {pos.companyName}
                        </span>
                      </button>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {shockMode === 'uniform'
                        ? '1,00 (uniform)'
                        : pos.betaAvailable
                          ? formatNumber(pos.betaUsed, 2)
                          : `${UNAVAILABLE_LABEL} (1,00)`}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatPercent(pos.appliedDropPercent, 1)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatMoney(pos.valueBefore, summary.displayCurrency)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(pos.valueAfter, summary.displayCurrency)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(pos.lossValue, summary.displayCurrency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatPercent(pos.weightBeforePercent, 1)} → {formatPercent(pos.weightAfterPercent, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div
        role="note"
        className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300"
      >
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
        <p>
          <strong className="text-slate-900 dark:text-slate-100">
            Notă educativă — Simulare de stres, nu predicție:
          </strong>{' '}
          În scăderile reale de piață, corelațiile dintre active pot crește temporar, iar companiile cu Beta istoric mic pot suferi corecții mai ample decât sugerează trecutul. Numerarul rămâne nominal constant, crescând procentual în portofoliu și oferind flexibilitate pentru rebalansare.
        </p>
      </div>
    </section>
  );
}
