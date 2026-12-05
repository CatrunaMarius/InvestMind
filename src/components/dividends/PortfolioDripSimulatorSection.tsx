/**
 * Simulator DRIP pe deținerile curente din portofoliu:
 * Calculează efectul de creștere compusă dacă toate dividendele încasate
 * pe pozițiile actuale sunt reinvestite automat la prețurile curente de piață.
 */
import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  CompanyProfile,
  CurrencyCode,
  DividendTaxConfig,
  PortfolioPosition,
} from '../../types/finance';
import { simulatePortfolioHoldingsDrip } from '../../utils/dividendCalc';
import { formatMoney, formatNumber, formatPercent } from '../../utils/formatters';
import { DripComparisonChart } from '../common/Charts';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface PortfolioDripSimulatorSectionProps {
  positions: PortfolioPosition[];
  companiesByTicker: Record<string, CompanyProfile>;
  displayCurrency: CurrencyCode;
  taxConfig: DividendTaxConfig;
  commissionPercent?: number;
  onSelectTicker: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

const HORIZON_OPTIONS: Array<1 | 3 | 5 | 10 | 20> = [1, 3, 5, 10, 20];

export function PortfolioDripSimulatorSection({
  positions,
  companiesByTicker,
  displayCurrency,
  taxConfig,
  commissionPercent = 0,
  onSelectTicker,
  onExplain,
}: PortfolioDripSimulatorSectionProps) {
  const [years, setYears] = useState<1 | 3 | 5 | 10 | 20>(10);
  const [includeTaxesAndFees, setIncludeTaxesAndFees] = useState<boolean>(true);
  const [annualPriceGrowth, setAnnualPriceGrowth] = useState<string>('0');
  const [annualDividendGrowth, setAnnualDividendGrowth] = useState<string>('0');

  const parsedPriceGrowth = useMemo(() => {
    const val = Number(annualPriceGrowth);
    return Number.isFinite(val) ? Math.max(-20, Math.min(30, val)) : 0;
  }, [annualPriceGrowth]);

  const parsedDivGrowth = useMemo(() => {
    const val = Number(annualDividendGrowth);
    return Number.isFinite(val) ? Math.max(-20, Math.min(30, val)) : 0;
  }, [annualDividendGrowth]);

  const result = useMemo(
    () =>
      simulatePortfolioHoldingsDrip({
        positions,
        companiesByTicker,
        displayCurrency,
        years,
        taxConfig,
        commissionPercent,
        includeTaxesAndFees,
        annualPriceGrowthPercent: parsedPriceGrowth,
        annualDividendGrowthPercent: parsedDivGrowth,
      }),
    [
      positions,
      companiesByTicker,
      displayCurrency,
      years,
      taxConfig,
      commissionPercent,
      includeTaxesAndFees,
      parsedPriceGrowth,
      parsedDivGrowth,
    ],
  );

  const dividendIncomeGainPercent =
    result.initialAnnualDividend > 0
      ? ((result.finalAnnualDividendWithDrip - result.initialAnnualDividend) /
          result.initialAnnualDividend) *
        100
      : 0;

  return (
    <section
      aria-label="Simulator DRIP pe deținerile curente din portofoliu"
      data-testid="portfolio-drip-simulator"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Antet */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-start dark:border-slate-800">
        <div>
          <div className="flex items-center gap-1.5">
            <RefreshCw
              className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Simulator DRIP pe deținerile curente (reinvestire la prețurile de piață)
            </h2>
            <ExplanationTrigger
              termId="drip"
              label="Simulator DRIP pe portofoliul actual"
              valueText={formatMoney(result.finalWithDripValue, displayCurrency, 0)}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Calculează efectul dobânzii compuse direct pe pozițiile tale din portofoliu dacă fiecare dividend încasat cumpără automat acțiuni noi la prețurile curente de piață.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Regim taxare DRIP portofoliu"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setIncludeTaxesAndFees(true)}
              aria-pressed={includeTaxesAndFees}
              className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                includeTaxesAndFees
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Net (după taxe)
            </button>
            <button
              type="button"
              onClick={() => setIncludeTaxesAndFees(false)}
              aria-pressed={!includeTaxesAndFees}
              className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                !includeTaxesAndFees
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Brut (0% reținere)
            </button>
          </div>

          <div
            role="group"
            aria-label="Orizont simulare DRIP portofoliu"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            {HORIZON_OPTIONS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setYears(yr)}
                aria-pressed={years === yr}
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  years === yr
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {yr} {yr === 1 ? 'an' : 'ani'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ipoteze opționale de preț / creștere dividend */}
      <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/40">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Ipoteză implicită:
          </span>{' '}
          reinvestire la prețurile curente de piață (0% apreciere preț / 0% creștere DPS), pentru a izola pur efectul compunerii dividendelor. Poți ajusta opțional mai jos:
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span>Preț %/an</span>
            <input
              type="number"
              min="-20"
              max="30"
              step="0.5"
              aria-label="Apreciere anuală estimată a prețului (%)"
              value={annualPriceGrowth}
              onChange={(e) => setAnnualPriceGrowth(e.target.value)}
              className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span>Creștere DPS %/an</span>
            <input
              type="number"
              min="-20"
              max="30"
              step="0.5"
              aria-label="Creștere anuală estimată a dividendului (%)"
              value={annualDividendGrowth}
              onChange={(e) => setAnnualDividendGrowth(e.target.value)}
              className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
        </div>
      </div>

      {result.holdings.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Nu există poziții active în portofoliu pentru a rula simularea DRIP.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adaugă tranzacții în portofoliu pentru a vedea câte acțiuni suplimentare generează reinvestirea automată a dividendelor.
          </p>
        </div>
      ) : (
        <>
          {/* 4 Carduri sumar */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Portofoliu după {years} {years === 1 ? 'an' : 'ani'} (cu DRIP)
              </span>
              <div
                data-testid="portfolio-drip-with-value"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400"
              >
                {formatMoney(result.finalWithDripValue, displayCurrency)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Valoare inițială: {formatMoney(result.initialPortfolioValue, displayCurrency)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Fără DRIP (dividende păstrate cash)
              </span>
              <div
                data-testid="portfolio-drip-without-value"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatMoney(result.finalWithoutDripValue, displayCurrency)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {result.payingHoldingsCount} poziții cu dividend · {result.nonPayingHoldingsCount} fără dividend
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Efect compus suplimentar (DRIP)
              </span>
              <div
                data-testid="portfolio-drip-bonus-value"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
              >
                +{formatMoney(result.dripCompoundBonusValue, displayCurrency)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-300">
                +{formatPercent(result.dripCompoundBonusPercent, 2)} peste varianta fără reinvestire
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Dividend anual în anul {years}
              </span>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(result.finalAnnualDividendWithDrip, displayCurrency)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Inițial: {formatMoney(result.initialAnnualDividend, displayCurrency)} (+
                {formatPercent(dividendIncomeGainPercent, 1)})
              </div>
            </div>
          </div>

          {/* Grafic anual + tabel pe dețineri */}
          <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-5">
              <DripComparisonChart rows={result.yearlyRows} currency={displayCurrency} />
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 xl:col-span-7 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-3 py-2.5 font-medium">Deținere</th>
                    <th className="px-2 py-2.5 text-right font-medium">Preț piață</th>
                    <th className="px-2 py-2.5 text-right font-medium">Acțiuni (Inițial → DRIP)</th>
                    <th className="px-2 py-2.5 text-right font-medium">Dividend/an</th>
                    <th className="px-2 py-2.5 text-right font-medium">Valoare cu DRIP</th>
                    <th className="px-3 py-2.5 text-right font-medium">Plus compus DRIP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {result.holdings.map((h) => (
                    <tr
                      key={h.ticker}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectTicker(h.ticker)}
                          className="text-left hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:text-blue-400"
                        >
                          <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                            {h.ticker}
                          </div>
                          <div className="max-w-[140px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {h.companyName}
                          </div>
                        </button>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMoney(h.currentPriceDisplay, displayCurrency)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        <div className="text-slate-800 dark:text-slate-200">
                          {formatNumber(h.initialShares, 2)} →{' '}
                          <strong className="text-blue-600 dark:text-blue-400">
                            {formatNumber(h.finalSharesWithDrip, 2)}
                          </strong>
                        </div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          {h.addedSharesFromDrip > 0
                            ? `+${formatNumber(h.addedSharesFromDrip, 2)} acț.`
                            : 'Fără dividend'}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {h.paysDividend ? (
                          <div>
                            <span>{formatMoney(h.initialAnnualDividendDisplay, displayCurrency)}</span>
                            <span className="text-slate-400"> → </span>
                            <strong className="text-emerald-600 dark:text-emerald-400">
                              {formatMoney(h.finalAnnualDividendWithDripDisplay, displayCurrency)}
                            </strong>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(h.finalValueWithDrip, displayCurrency)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {h.dripCompoundBonusDisplay > 0 ? (
                          <div>
                            <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                              +{formatMoney(h.dripCompoundBonusDisplay, displayCurrency)}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              +{formatPercent(h.dripCompoundBonusPercent, 1)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
