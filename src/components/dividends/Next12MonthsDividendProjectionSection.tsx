/**
 * Proiecție vizuală și tabelară a venitului lunar estimat din dividende
 * pentru următoarele 12 luni calendaristice, pe baza deținerilor curente din portofoliu.
 */
import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, TrendingUp } from 'lucide-react';
import type {
  CompanyProfile,
  CurrencyCode,
  DividendTaxConfig,
  PortfolioPosition,
} from '../../types/finance';
import { buildNext12MonthsDividendProjection } from '../../utils/dividendCalc';
import { formatMoney, formatPercent } from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface Next12MonthsDividendProjectionSectionProps {
  positions: PortfolioPosition[];
  companiesByTicker: Record<string, CompanyProfile>;
  displayCurrency: CurrencyCode;
  taxConfig: DividendTaxConfig;
  commissionPercent?: number;
  onSelectTicker: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

export function Next12MonthsDividendProjectionSection({
  positions,
  companiesByTicker,
  displayCurrency,
  taxConfig,
  commissionPercent = 0,
  onSelectTicker,
  onExplain,
}: Next12MonthsDividendProjectionSectionProps) {
  const [displayMode, setDisplayMode] = useState<'net' | 'gross'>('net');

  const projection = useMemo(
    () =>
      buildNext12MonthsDividendProjection(
        positions,
        companiesByTicker,
        displayCurrency,
        taxConfig,
        commissionPercent,
      ),
    [positions, companiesByTicker, displayCurrency, taxConfig, commissionPercent],
  );

  const defaultSelectedKey = useMemo(() => {
    const firstWithPayout = projection.months.find((m) => m.grossAmountDisplay > 0);
    return firstWithPayout?.monthKey ?? projection.months[0]?.monthKey ?? '';
  }, [projection.months]);

  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(defaultSelectedKey);

  useEffect(() => {
    if (!projection.months.some((m) => m.monthKey === selectedMonthKey)) {
      setSelectedMonthKey(defaultSelectedKey);
    }
  }, [projection.months, selectedMonthKey, defaultSelectedKey]);

  const activeMonth = useMemo(
    () =>
      projection.months.find((m) => m.monthKey === selectedMonthKey) ??
      projection.months[0] ??
      null,
    [projection.months, selectedMonthKey],
  );

  const maxChartValue = useMemo(() => {
    const maxVal = Math.max(...projection.months.map((m) => m.grossAmountDisplay), 0);
    return maxVal > 0 ? maxVal : 1;
  }, [projection.months]);

  const activeTotal12M =
    displayMode === 'net' ? projection.totalNet12M : projection.totalGross12M;
  const activeAverageMonthly =
    displayMode === 'net' ? projection.averageMonthlyNet : projection.averageMonthlyGross;
  const totalDeductions12M = Number(
    (projection.totalTax12M + projection.totalCommission12M).toFixed(2),
  );
  const effectiveDragPercent =
    projection.totalGross12M > 0
      ? (totalDeductions12M / projection.totalGross12M) * 100
      : 0;

  return (
    <section
      aria-label="Proiecție venit lunar din dividende pe următoarele 12 luni"
      data-testid="next-12m-dividend-projection"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Antet secțiune */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start dark:border-slate-800">
        <div>
          <div className="flex items-center gap-1.5">
            <CalendarRange
              className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Proiecție venit lunar din dividende (următoarele 12 luni)
            </h2>
            <ExplanationTrigger
              termId="realizedVsForecastDividends"
              label="Proiecție dividende pe următoarele 12 luni"
              valueText={formatMoney(projection.totalNet12M, displayCurrency)}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Estimare lună cu lună pe baza deținerilor curente din portofoliu, frecvenței de plată, impozitelor configurate pe țară și comisionului brokerului ({formatPercent(commissionPercent, 1)}).
          </p>
        </div>

        <div
          role="group"
          aria-label="Mod afișare venit dividende 12 luni"
          className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setDisplayMode('net')}
            aria-pressed={displayMode === 'net'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              displayMode === 'net'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Venit Net
          </button>
          <button
            type="button"
            onClick={() => setDisplayMode('gross')}
            aria-pressed={displayMode === 'gross'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              displayMode === 'gross'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Venit Brut
          </button>
        </div>
      </div>

      {/* Indicatori sumar 12 luni */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Total estimat 12 luni ({displayMode === 'net' ? 'Net' : 'Brut'})
          </span>
          <div
            data-testid="next-12m-total-value"
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              displayMode === 'net'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-blue-600 dark:text-blue-400'
            }`}
          >
            {formatMoney(activeTotal12M, displayCurrency)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            Medie lunară: {formatMoney(activeAverageMonthly, displayCurrency)} / lună
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Impozite &amp; comisioane estimate (12L)
          </span>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            -{formatMoney(totalDeductions12M, displayCurrency)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            Rată efectivă reținută: {formatPercent(effectiveDragPercent, 1)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Luna cu încasări maxime
          </span>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {projection.peakMonth
              ? formatMoney(
                  displayMode === 'net'
                    ? projection.peakMonth.netAmountDisplay
                    : projection.peakMonth.grossAmountDisplay,
                  displayCurrency,
                )
              : formatMoney(0, displayCurrency)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {projection.peakMonth ? projection.peakMonth.label : 'Fără plăți prognozate'}
          </div>
        </div>
      </div>

      {projection.totalGross12M <= 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Nu există încă poziții plătitoare de dividende în portofoliul activ.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adaugă o companie sau un ETF cu dividend (ex. O, JNJ, KO, SCHD, TLV.RO) pentru a vedea proiecția lunară pe următoarele 12 luni.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Stânga: Grafic vizual interactiv pe 12 luni + detaliu lună selectată */}
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-slate-200 p-4 xl:col-span-6 dark:border-slate-800">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Grafic lunar estimat ({displayMode === 'net' ? 'Net vs. Brut' : 'Brut lunar'})
                </span>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  {displayMode === 'net' ? (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
                        Venit Net
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                        Taxe &amp; comision
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                      Venit Brut
                    </span>
                  )}
                </div>
              </div>

              {/* 12 coloane interactive */}
              <div
                className="grid h-48 grid-cols-12 items-end gap-1.5 pt-4"
                role="list"
                aria-label="Bare proiecție dividende pe 12 luni"
              >
                {projection.months.map((m) => {
                  const isSelected = activeMonth?.monthKey === m.monthKey;
                  const grossPct =
                    m.grossAmountDisplay > 0
                      ? Math.max(8, Math.round((m.grossAmountDisplay / maxChartValue) * 100))
                      : 3;
                  const netShareOfGross =
                    m.grossAmountDisplay > 0
                      ? Math.max(0, Math.min(100, (m.netAmountDisplay / m.grossAmountDisplay) * 100))
                      : 0;
                  const displayedVal =
                    displayMode === 'net' ? m.netAmountDisplay : m.grossAmountDisplay;

                  return (
                    <div
                      key={m.monthKey}
                      role="listitem"
                      className="flex h-full flex-col items-center justify-end gap-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMonthKey(m.monthKey)}
                        aria-label={`${m.fullLabel}: ${formatMoney(displayedVal, displayCurrency)}`}
                        aria-pressed={isSelected}
                        title={`${m.fullLabel} — Net: ${formatMoney(m.netAmountDisplay, displayCurrency)} / Brut: ${formatMoney(m.grossAmountDisplay, displayCurrency)}`}
                        className={`group flex w-full flex-1 flex-col items-center justify-end rounded-md px-0.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                          isSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex w-full flex-1 items-end justify-center">
                          {m.grossAmountDisplay <= 0 ? (
                            <div
                              className="w-full max-w-[24px] rounded-t bg-slate-200 dark:bg-slate-800"
                              style={{ height: '3%' }}
                            />
                          ) : displayMode === 'net' ? (
                            <div
                              className={`flex w-full max-w-[24px] flex-col justify-end overflow-hidden rounded-t bg-slate-300 transition-all dark:bg-slate-700 ${
                                isSelected ? 'ring-2 ring-blue-600 dark:ring-blue-400' : ''
                              }`}
                              style={{ height: `${grossPct}%` }}
                            >
                              <div
                                className="w-full bg-emerald-500 transition-all dark:bg-emerald-500"
                                style={{ height: `${netShareOfGross}%` }}
                              />
                            </div>
                          ) : (
                            <div
                              className={`w-full max-w-[24px] rounded-t bg-blue-600 transition-all dark:bg-blue-500 ${
                                isSelected ? 'ring-2 ring-slate-900 dark:ring-white' : ''
                              }`}
                              style={{ height: `${grossPct}%` }}
                            />
                          )}
                        </div>
                        <span
                          className={`mt-1.5 font-mono text-[10px] leading-none whitespace-nowrap ${
                            isSelected
                              ? 'font-bold text-blue-700 dark:text-blue-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {m.shortLabel.split(' ')[0]}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Detaliu lună selectată */}
            {activeMonth ? (
              <div
                data-testid="next-12m-selected-month-detail"
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
                  <div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {activeMonth.fullLabel}
                    </span>
                    <span className="ml-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      Cumulat 12L: {formatMoney(
                        displayMode === 'net'
                          ? activeMonth.cumulativeNetDisplay
                          : activeMonth.cumulativeGrossDisplay,
                        displayCurrency,
                      )}
                    </span>
                  </div>
                  <div className="font-mono text-xs tabular-nums">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Net: {formatMoney(activeMonth.netAmountDisplay, displayCurrency)}
                    </span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Brut: {formatMoney(activeMonth.grossAmountDisplay, displayCurrency)}
                    </span>
                  </div>
                </div>

                {activeMonth.items.length === 0 ? (
                  <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                    Nu sunt programate plăți de dividende în această lună pe baza calendarului curent al deținerilor.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {activeMonth.items.map((item) => (
                      <button
                        key={`${activeMonth.monthKey}-${item.ticker}`}
                        type="button"
                        onClick={() => onSelectTicker(item.ticker)}
                        className="inline-flex min-h-[34px] items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-500 dark:hover:text-blue-400"
                      >
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {item.ticker}
                        </span>
                        <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatMoney(
                            displayMode === 'net'
                              ? item.netAmountDisplay
                              : item.grossAmountDisplay,
                            displayCurrency,
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Dreapta: Tabel detaliat pe cele 12 luni */}
          <div className="overflow-x-auto rounded-lg border border-slate-200 xl:col-span-6 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-3 py-2.5 font-medium">Lună</th>
                  <th className="px-2 py-2.5 font-medium">Plătitori</th>
                  <th className="px-2 py-2.5 text-right font-medium">Brut</th>
                  <th className="px-2 py-2.5 text-right font-medium">Rețineri</th>
                  <th className="px-2 py-2.5 text-right font-medium">Net</th>
                  <th className="px-3 py-2.5 text-right font-medium">Cumulat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {projection.months.map((m) => {
                  const isSelected = activeMonth?.monthKey === m.monthKey;
                  const deductions = Number(
                    (m.taxAmountDisplay + m.commissionAmountDisplay).toFixed(2),
                  );
                  const cumulative =
                    displayMode === 'net' ? m.cumulativeNetDisplay : m.cumulativeGrossDisplay;

                  return (
                    <tr
                      key={m.monthKey}
                      onClick={() => setSelectedMonthKey(m.monthKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-3 py-2 font-medium whitespace-nowrap text-slate-900 dark:text-slate-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMonthKey(m.monthKey);
                          }}
                          className="text-left hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:text-blue-400"
                        >
                          {m.shortLabel}
                        </button>
                      </td>
                      <td className="px-2 py-2 text-slate-600 dark:text-slate-400">
                        {m.items.length === 0 ? (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        ) : (
                          <span className="font-mono text-[11px]">
                            {m.items
                              .slice(0, 3)
                              .map((it) => it.ticker)
                              .join(', ')}
                            {m.items.length > 3 ? ` +${m.items.length - 3}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMoney(m.grossAmountDisplay, displayCurrency)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                        {deductions > 0 ? `-${formatMoney(deductions, displayCurrency)}` : formatMoney(0, displayCurrency)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatMoney(m.netAmountDisplay, displayCurrency)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatMoney(cumulative, displayCurrency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <td className="px-3 py-2.5 text-slate-900 dark:text-slate-100" colSpan={2}>
                    <span className="inline-flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      Total 12 luni
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(projection.totalGross12M, displayCurrency)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                    -{formatMoney(totalDeductions12M, displayCurrency)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatMoney(projection.totalNet12M, displayCurrency)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {formatMoney(activeTotal12M, displayCurrency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
