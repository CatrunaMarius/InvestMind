/**
 * Calculatoare interactive de valoare intrinsecă (DCF în 2 etape & DDM Gordon / 2 etape)
 * cu ipoteze complet editabile de utilizator și marcaj clar „indisponibil” când modelul nu se aplică.
 */
import { useEffect, useState } from 'react';
import { Calculator, RotateCcw } from 'lucide-react';
import type {
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  DcfValuationInputs,
  DdmValuationInputs,
} from '../../types/finance';
import {
  calculateDcfValuation,
  calculateDdmValuation,
  getDefaultDcfInputs,
  getDefaultDdmInputs,
} from '../../utils/companyAnalysisCalc';
import {
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';

interface CompanyIntrinsicValueProps {
  company: CompanyProfile;
  supplement?: CompanySeekingAlphaSupplement | null;
  onExplain?: (termId: string, valueText?: string) => void;
}

export function CompanyIntrinsicValue({
  company,
  supplement,
  onExplain,
}: CompanyIntrinsicValueProps) {
  const [dcfInputs, setDcfInputs] = useState<DcfValuationInputs>(() => getDefaultDcfInputs(company));
  const [ddmInputs, setDdmInputs] = useState<DdmValuationInputs>(() => getDefaultDdmInputs(company));

  useEffect(() => {
    setDcfInputs(getDefaultDcfInputs(company));
    setDdmInputs(getDefaultDdmInputs(company));
  }, [company.ticker]);

  const dcf = calculateDcfValuation(company, supplement, dcfInputs);
  const ddm = calculateDdmValuation(company, ddmInputs);

  return (
    <div className="space-y-6">
      {/* 1. Model DCF (Discounted Cash Flow) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Calculator className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Valoare intrinsecă DCF (Fluxuri de numerar actualizate) — {company.ticker}
                </h2>
                <ExplanationTrigger
                  termId="dcfValuation"
                  label="Evaluare prin modelul DCF"
                  valueText={
                    dcf.available && dcf.intrinsicValuePerShare !== null
                      ? formatMoney(dcf.intrinsicValuePerShare, company.currency)
                      : UNAVAILABLE_LABEL
                  }
                  onExplain={onExplain}
                />
              </div>
              <SourceAttribution
                source={supplement?.source ?? company.source}
                lastUpdated={supplement?.lastUpdated ?? company.lastUpdated}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDcfInputs(getDefaultDcfInputs(company))}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Resetează ipotezele</span>
          </button>
        </div>

        {!dcf.available ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">{UNAVAILABLE_LABEL}:</strong>{' '}
            {dcf.reasonIfUnavailable}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Ipoteze editabile */}
            <div className="space-y-3 lg:col-span-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Ipotezele tale (editabile)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Rată actualizare / WACC (%)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="3"
                    max="25"
                    aria-label="Rată actualizare WACC DCF (%)"
                    value={dcfInputs.waccPercent}
                    onChange={(e) =>
                      setDcfInputs((p) => ({ ...p, waccPercent: Number(e.target.value) || 0 }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Creștere FCF Etapa 1 (%)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="-15"
                    max="35"
                    aria-label="Creștere anuală FCF etapa 1 (%)"
                    value={dcfInputs.stage1GrowthPercent}
                    onChange={(e) =>
                      setDcfInputs((p) => ({
                        ...p,
                        stage1GrowthPercent: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Creștere perpetuă (%)
                  </span>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    max="6"
                    aria-label="Creștere perpetuă terminală (%)"
                    value={dcfInputs.terminalGrowthPercent}
                    onChange={(e) =>
                      setDcfInputs((p) => ({
                        ...p,
                        terminalGrowthPercent: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Orizont proiecție (ani)
                  </span>
                  <input
                    type="number"
                    step="1"
                    min="3"
                    max="10"
                    aria-label="Orizont proiecție DCF în ani"
                    value={dcfInputs.projectionYears}
                    onChange={(e) =>
                      setDcfInputs((p) => ({
                        ...p,
                        projectionYears: Number(e.target.value) || 5,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                <label className="block space-y-1 text-xs sm:col-span-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Marjă de siguranță dorită (%)
                  </span>
                  <input
                    type="number"
                    step="5"
                    min="0"
                    max="50"
                    aria-label="Marjă de siguranță DCF (%)"
                    value={dcfInputs.marginOfSafetyPercent}
                    onChange={(e) =>
                      setDcfInputs((p) => ({
                        ...p,
                        marginOfSafetyPercent: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Bază de calcul: FCF de pornire{' '}
                <strong className="font-mono text-slate-700 dark:text-slate-200">
                  {dcf.baseFcfBillions !== null
                    ? `${formatNumber(dcf.baseFcfBillions, 2)} mld. ${company.currency}`
                    : UNAVAILABLE_LABEL}
                </strong>{' '}
                împărțit la{' '}
                <strong className="font-mono text-slate-700 dark:text-slate-200">
                  {dcf.sharesOutstandingMillions !== null
                    ? `${formatNumber(dcf.sharesOutstandingMillions, 0)} mil. acțiuni`
                    : UNAVAILABLE_LABEL}
                </strong>
                .
              </p>
            </div>

            {/* Rezultate DCF */}
            <div className="space-y-4 lg:col-span-7">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Valoare intrinsecă / acțiune</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {dcf.intrinsicValuePerShare !== null
                      ? formatMoney(dcf.intrinsicValuePerShare, company.currency)
                      : UNAVAILABLE_LABEL}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    Preț curent: {formatMoney(company.currentPrice, company.currency)}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Diferență vs. preț curent
                  </div>
                  <div
                    className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                      (dcf.upsidePercent ?? 0) >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {dcf.upsidePercent !== null
                      ? formatPercent(dcf.upsidePercent, 1, true)
                      : UNAVAILABLE_LABEL}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {(dcf.upsidePercent ?? 0) >= 0
                      ? 'Sub valoarea estimată'
                      : 'Peste valoarea estimată'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Preț cu marjă siguranță ({dcfInputs.marginOfSafetyPercent}%)
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {dcf.targetBuyPriceWithMos !== null
                      ? formatMoney(dcf.targetBuyPriceWithMos, company.currency)
                      : UNAVAILABLE_LABEL}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Reper educativ de prudență
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <th className="px-3 py-2 font-medium">An proiecție</th>
                      <th className="px-3 py-2 text-right font-medium">FCF proiectat (mld.)</th>
                      <th className="px-3 py-2 text-right font-medium">FCF actualizat (PV)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {dcf.projectedYears.map((yr) => (
                      <tr key={yr.yearOffset}>
                        <td className="px-3 py-2 font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                          Anul +{yr.yearOffset}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatNumber(yr.fcfBillions, 2)} {company.currency}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatNumber(yr.discountedFcfBillions, 2)} {company.currency}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-800 dark:bg-slate-800/40">
                      <td className="px-3 py-2 text-slate-900 dark:text-slate-100">
                        Total PV explicit + PV Terminal
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumber(dcf.pvExplicitFcfBillions, 2)} + {formatNumber(dcf.pvTerminalValueBillions, 2)} mld.
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatNumber(dcf.totalIntrinsicEquityBillions, 2)} mld. {company.currency}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Model DDM (Dividend Discount Model) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Model de actualizare a dividendelor (DDM — Gordon & 2 Etape)
              </h2>
              <ExplanationTrigger
                termId="ddmValuation"
                label="Modelul de dividende DDM"
                valueText={
                  ddm.available && ddm.twoStageValuePerShare !== null
                    ? formatMoney(ddm.twoStageValuePerShare, company.currency)
                    : UNAVAILABLE_LABEL
                }
                onExplain={onExplain}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Utile în special la companii mature, bănci, REIT-uri și plătitori constanți de dividende.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDdmInputs(getDefaultDdmInputs(company))}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Resetează DDM</span>
          </button>
        </div>

        {!company.dividend.paysDividend ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">{UNAVAILABLE_LABEL}:</strong>{' '}
            {ddm.reasonIfUnavailable}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Randament cerut de tine r (%)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min="4"
                  max="25"
                  aria-label="Randament cerut DDM (%)"
                  value={ddmInputs.requiredReturnPercent}
                  onChange={(e) =>
                    setDdmInputs((p) => ({ ...p, requiredReturnPercent: Number(e.target.value) || 0 }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Creștere dividend Etapa 1 (%)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min="-5"
                  max="25"
                  aria-label="Creștere dividend etapa 1 DDM (%)"
                  value={ddmInputs.stage1GrowthPercent}
                  onChange={(e) =>
                    setDdmInputs((p) => ({ ...p, stage1GrowthPercent: Number(e.target.value) || 0 }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Durată Etapa 1 (ani)
                </span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="10"
                  aria-label="Ani etapa 1 DDM"
                  value={ddmInputs.stage1Years}
                  onChange={(e) =>
                    setDdmInputs((p) => ({ ...p, stage1Years: Number(e.target.value) || 5 }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Creștere perpetuă g (%)
                </span>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="8"
                  aria-label="Creștere perpetuă dividend (%)"
                  value={ddmInputs.perpetualGrowthPercent}
                  onChange={(e) =>
                    setDdmInputs((p) => ({
                      ...p,
                      perpetualGrowthPercent: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Marjă de siguranță (%)
                </span>
                <input
                  type="number"
                  step="5"
                  min="0"
                  max="50"
                  aria-label="Marjă de siguranță DDM (%)"
                  value={ddmInputs.marginOfSafetyPercent}
                  onChange={(e) =>
                    setDdmInputs((p) => ({
                      ...p,
                      marginOfSafetyPercent: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="lg:col-span-7">
              {!ddm.available ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  {ddm.reasonIfUnavailable}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Valoare model Gordon Growth
                    </div>
                    <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {ddm.gordonValuePerShare !== null
                        ? formatMoney(ddm.gordonValuePerShare, company.currency)
                        : UNAVAILABLE_LABEL}
                    </div>
                    <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      Dividend anual curent: {formatMoney(ddm.currentAnnualDps, company.currency)}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Valoare DDM în 2 etape
                    </div>
                    <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {ddm.twoStageValuePerShare !== null
                        ? formatMoney(ddm.twoStageValuePerShare, company.currency)
                        : UNAVAILABLE_LABEL}
                    </div>
                    <div
                      className={`mt-1 font-mono text-[11px] font-semibold tabular-nums ${
                        (ddm.upsidePercent ?? 0) >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      Diferență vs. preț:{' '}
                      {ddm.upsidePercent !== null
                        ? formatPercent(ddm.upsidePercent, 1, true)
                        : UNAVAILABLE_LABEL}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 sm:col-span-2 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Reper cu marjă de siguranță ({ddmInputs.marginOfSafetyPercent}%)
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
                          {ddm.targetBuyPriceWithMos !== null
                            ? formatMoney(ddm.targetBuyPriceWithMos, company.currency)
                            : UNAVAILABLE_LABEL}
                        </div>
                      </div>
                      <p className="max-w-md text-xs text-slate-600 dark:text-slate-300">
                        Modelele DCF și DDM depind sensibil de ipotezele de creștere și rata de actualizare; folosește-le ca exercițiu comparativ, nu ca țintă absolută.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
