/**
 * Secțiune interactivă de vizualizare a expunerii portofoliului pe sectoare economice și industrii
 * cu mod Treemap interactiv și Grafic Radar comparat cu pragul maxim de concentrare.
 */
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Radar } from 'lucide-react';
import type {
  CompanyProfile,
  ConcentrationThresholds,
  PortfolioSummary,
  SectorExposureNode,
} from '../../types/finance';
import { formatMoney, formatNumber } from '../../utils/formatters';
import {
  buildSectorIndustryExposure,
  computeTreemapRects,
} from '../../utils/portfolioAnalytics';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface SectorIndustryExposureSectionProps {
  summary: PortfolioSummary;
  companiesByTicker: Record<string, CompanyProfile>;
  thresholds: ConcentrationThresholds;
  onInspectCompany: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

const SECTOR_PALETTE = [
  '#2563eb', // blue-600
  '#0284c7', // sky-600
  '#0d9488', // teal-600
  '#4f46e5', // indigo-600
  '#059669', // emerald-600
  '#7c3aed', // violet-600
  '#64748b', // slate-500
];

function SectorRadarChart({
  sectors,
  maxSectorLimitPercent,
  selectedSector,
  onSelectSector,
}: {
  sectors: SectorExposureNode[];
  maxSectorLimitPercent: number;
  selectedSector: string | null;
  onSelectSector: (sector: string) => void;
}) {
  const axes = sectors.slice(0, 8);
  if (axes.length < 3) {
    return (
      <div className="flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p className="font-medium text-slate-700 dark:text-slate-200">
          Sunt necesare cel puțin 3 sectoare economice distincte pentru graficul Radar.
        </p>
        <p className="mt-1">
          Momentan portofoliul are {axes.length} {axes.length === 1 ? 'sector' : 'sectoare'} — folosește vizualizarea Treemap pentru analiza detaliată pe industrii.
        </p>
      </div>
    );
  }

  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 104;
  const maxWeight = Math.max(
    ...axes.map((s) => s.weightPercent),
    maxSectorLimitPercent,
    25,
  );
  const scaleMax = Math.ceil(maxWeight / 10) * 10;

  const angleFor = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / axes.length;
  const pointAt = (idx: number, pctValue: number) => {
    const ratio = Math.min(1, Math.max(0, pctValue / scaleMax));
    const r = ratio * radius;
    const angle = angleFor(idx);
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const dataPoints = axes.map((s, idx) => pointAt(idx, s.weightPercent));
  const dataPolygon = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const thresholdPoints = axes.map((_, idx) => pointAt(idx, maxSectorLimitPercent));
  const thresholdPolygon = thresholdPoints
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-72 w-full max-w-[360px] overflow-visible"
        role="img"
        aria-label="Grafic Radar expunere pe sectoare economice"
      >
        {[0.25, 0.5, 0.75, 1].map((ringRatio) => {
          const ringPts = axes
            .map((_, idx) => {
              const r = radius * ringRatio;
              const angle = angleFor(idx);
              return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={ringRatio}
              points={ringPts}
              fill="none"
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeWidth="1"
            />
          );
        })}

        {axes.map((sec, idx) => {
          const end = pointAt(idx, scaleMax);
          const angle = angleFor(idx);
          const labelR = radius + 24;
          const lx = cx + labelR * Math.cos(angle);
          const ly = cy + labelR * Math.sin(angle);
          const textAnchor =
            Math.cos(angle) > 0.2 ? 'start' : Math.cos(angle) < -0.2 ? 'end' : 'middle';
          const shortName = sec.sector.length > 16 ? `${sec.sector.slice(0, 15)}…` : sec.sector;
          const isSelected = selectedSector === sec.sector;

          return (
            <g key={sec.sector}>
              <line
                x1={cx}
                y1={cy}
                x2={end.x}
                y2={end.y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeWidth="1"
              />
              <text
                x={lx}
                y={ly}
                textAnchor={textAnchor}
                dominantBaseline="middle"
                fontSize="10"
                onClick={() => onSelectSector(sec.sector)}
                className={`cursor-pointer font-medium ${
                  sec.exceedsLimit
                    ? 'fill-amber-600 dark:fill-amber-400'
                    : isSelected
                      ? 'fill-blue-600 dark:fill-blue-400'
                      : 'fill-slate-600 dark:fill-slate-300'
                }`}
              >
                {shortName} ({formatNumber(sec.weightPercent, 0)}%)
              </text>
            </g>
          );
        })}

        {/* Inel prag concentrare maximă */}
        <polygon
          points={thresholdPolygon}
          fill="none"
          stroke="#d97706"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Poligon expunere reală */}
        <polygon
          points={dataPolygon}
          fill="#2563eb"
          fillOpacity="0.18"
          stroke="#2563eb"
          strokeWidth="2"
        />

        {dataPoints.map((pt, idx) => {
          const sec = axes[idx];
          const isSelected = selectedSector === sec.sector;
          return (
            <circle
              key={sec.sector}
              cx={pt.x}
              cy={pt.y}
              r={isSelected ? 5.5 : 4}
              fill={sec.exceedsLimit ? '#d97706' : '#2563eb'}
              stroke="#ffffff"
              strokeWidth="1.5"
              className="cursor-pointer"
              onClick={() => onSelectSector(sec.sector)}
            >
              <title>{`${sec.sector}: ${formatNumber(sec.weightPercent, 1)}%`}</title>
            </circle>
          );
        })}

        <text
          x={cx + 4}
          y={cy - radius + 10}
          fontSize="9"
          className="fill-slate-400 font-mono dark:fill-slate-500"
        >
          {scaleMax}%
        </text>
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-600/70" aria-hidden="true" />
          Pondere curentă portofoliu
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 border-t-2 border-dashed border-amber-600" aria-hidden="true" />
          Prag concentrare maximă ({formatNumber(maxSectorLimitPercent, 0)}%)
        </span>
      </div>
    </div>
  );
}

export function SectorIndustryExposureSection({
  summary,
  companiesByTicker,
  thresholds,
  onInspectCompany,
  onExplain,
}: SectorIndustryExposureSectionProps) {
  const [viewMode, setViewMode] = useState<'treemap' | 'radar'>('treemap');
  const [selectedSectorName, setSelectedSectorName] = useState<string | null>(null);

  const exposure = useMemo(
    () =>
      buildSectorIndustryExposure(
        summary,
        companiesByTicker,
        thresholds.maxSectorPercent,
      ),
    [summary, companiesByTicker, thresholds.maxSectorPercent],
  );

  const activeSector = useMemo(() => {
    if (exposure.sectors.length === 0) return null;
    if (selectedSectorName) {
      const found = exposure.sectors.find((s) => s.sector === selectedSectorName);
      if (found) return found;
    }
    return exposure.sectors[0];
  }, [exposure.sectors, selectedSectorName]);

  const treemapWidth = 680;
  const treemapHeight = 290;
  const sectorRects = useMemo(
    () =>
      computeTreemapRects(
        exposure.sectors.map((sector) => ({ item: sector, value: sector.valueDisplay })),
        treemapWidth,
        treemapHeight,
      ),
    [exposure.sectors],
  );

  const ratingColorClass =
    exposure.diversificationRating === 'Concentrare ridicată'
      ? 'text-amber-600 dark:text-amber-400'
      : exposure.diversificationRating === 'Bine diversificat'
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-blue-600 dark:text-blue-400';

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      aria-label="Expunere pe sectoare economice și industrii"
    >
      <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Expunere pe sectoare economice și industrii
            </h2>
            <ExplanationTrigger
              termId="concentration"
              label="Diversificare pe sectoare și industrii"
              valueText={`HHI ${exposure.hhiScore}`}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Vizualizează distribuția capitalului pe sectoare și sub-industrii pentru a detecta riscurile de concentrare peste pragul de {formatNumber(exposure.maxSectorLimitPercent, 0)}%.
          </p>
        </div>

        <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('treemap')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === 'treemap'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Treemap interactiv</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('radar')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === 'radar'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Grafic Radar</span>
          </button>
        </div>
      </div>

      {exposure.sectors.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-6 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Adaugă cel puțin o poziție activă în portofoliu pentru a vizualiza expunerea pe sectoare și industrii.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Bandă sumar diversificare */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Acoperire portofoliu
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {exposure.sectorCount} sectoare · {exposure.industryCount} industrii
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Granularitate economică activă
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Indice concentrare (HHI)
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatNumber(exposure.hhiScore, 0)} / 10.000
              </div>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                ~{formatNumber(exposure.effectiveSectors, 1)} sectoare echivalente
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Evaluare diversificare
              </div>
              <div className={`mt-1.5 text-base font-bold ${ratingColorClass}`}>
                {exposure.diversificationRating}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {exposure.overweightSectorsCount > 0
                  ? `${exposure.overweightSectorsCount} ${exposure.overweightSectorsCount === 1 ? 'sector depășește' : 'sectoare depășesc'} limita de ${formatNumber(exposure.maxSectorLimitPercent, 0)}%`
                  : `Sub pragul maxim de ${formatNumber(exposure.maxSectorLimitPercent, 0)}% / sector`}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Concentrare principală
              </div>
              <div className="mt-1.5 truncate text-base font-bold text-slate-900 dark:text-slate-100">
                {exposure.topSector?.sector ?? '—'} (
                <span className="font-mono tabular-nums">
                  {formatNumber(exposure.topSector?.weightPercent ?? 0, 1)}%
                </span>
                )
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                Industrie top: {exposure.topIndustry?.industry ?? '—'} ({formatNumber(exposure.topIndustry?.weightPercent ?? 0, 1)}%)
              </p>
            </div>
          </div>

          {/* Vizualizare principală + Panou detalii sector/industrii */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              {viewMode === 'treemap' ? (
                <div className="space-y-2.5">
                  <svg
                    viewBox={`0 0 ${treemapWidth} ${treemapHeight}`}
                    className="w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60"
                    role="img"
                    aria-label="Treemap interactiv expunere pe sectoare și industrii"
                  >
                    {sectorRects.map((rect, idx) => {
                      const sector = rect.item;
                      const pad = 2.5;
                      const x = rect.x + pad;
                      const y = rect.y + pad;
                      const w = Math.max(0, rect.w - pad * 2);
                      const h = Math.max(0, rect.h - pad * 2);
                      const isSelected = activeSector?.sector === sector.sector;
                      const baseColor = sector.exceedsLimit
                        ? '#d97706'
                        : SECTOR_PALETTE[idx % SECTOR_PALETTE.length];

                      const innerRects =
                        w >= 95 && h >= 72
                          ? computeTreemapRects(
                              sector.industries.map((ind) => ({
                                item: ind,
                                value: ind.valueDisplay,
                              })),
                              Math.max(0, w - 12),
                              Math.max(0, h - 34),
                              x + 6,
                              y + 28,
                            )
                          : [];

                      return (
                        <g
                          key={sector.sector}
                          className="cursor-pointer"
                          onClick={() => setSelectedSectorName(sector.sector)}
                        >
                          <rect
                            x={x}
                            y={y}
                            width={w}
                            height={h}
                            rx={6}
                            fill={baseColor}
                            fillOpacity={isSelected ? 0.92 : 0.8}
                            stroke={isSelected ? '#0f172a' : '#ffffff'}
                            strokeWidth={isSelected ? 2 : 1.25}
                          >
                            <title>
                              {`${sector.sector}: ${formatNumber(sector.weightPercent, 1)}% (${formatMoney(sector.valueDisplay, summary.displayCurrency, 0)})${sector.exceedsLimit ? ' — Depășește pragul configurat' : ''}`}
                            </title>
                          </rect>

                          {innerRects.map((sub) => {
                            const sw = Math.max(0, sub.w - 3);
                            const sh = Math.max(0, sub.h - 3);
                            if (sw < 16 || sh < 16) return null;
                            return (
                              <g key={`${sector.sector}-${sub.item.industry}`}>
                                <rect
                                  x={sub.x + 1.5}
                                  y={sub.y + 1.5}
                                  width={sw}
                                  height={sh}
                                  rx={4}
                                  fill="#ffffff"
                                  fillOpacity={0.14}
                                  stroke="#ffffff"
                                  strokeOpacity={0.28}
                                  strokeWidth={0.8}
                                />
                                {sw >= 70 && sh >= 26 ? (
                                  <text
                                    x={sub.x + 6}
                                    y={sub.y + 16}
                                    fontSize="10"
                                    fill="#ffffff"
                                    fillOpacity={0.95}
                                    className="pointer-events-none font-medium"
                                  >
                                    {sub.item.industry.length > Math.floor(sw / 6.2)
                                      ? `${sub.item.industry.slice(0, Math.max(4, Math.floor(sw / 6.2) - 1))}…`
                                      : sub.item.industry}
                                  </text>
                                ) : null}
                                {sw >= 70 && sh >= 40 ? (
                                  <text
                                    x={sub.x + 6}
                                    y={sub.y + 30}
                                    fontSize="9.5"
                                    fill="#ffffff"
                                    fillOpacity={0.82}
                                    className="pointer-events-none font-mono tabular-nums"
                                  >
                                    {formatNumber(sub.item.weightPercent, 1)}% · {sub.item.tickers.join(', ')}
                                  </text>
                                ) : null}
                              </g>
                            );
                          })}

                          {w >= 64 && h >= 28 ? (
                            <text
                              x={x + 8}
                              y={y + 18}
                              fontSize="11.5"
                              fontWeight="700"
                              fill="#ffffff"
                              className="pointer-events-none"
                            >
                              {sector.sector.length > Math.floor((w - 50) / 6.5)
                                ? `${sector.sector.slice(0, Math.max(4, Math.floor((w - 50) / 6.5)))}…`
                                : sector.sector}{' '}
                              ({formatNumber(sector.weightPercent, 1)}%)
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                  </svg>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Apasă pe un bloc sectorial pentru a inspecta industriile și companiile din interior.</span>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                        În limitele pragului
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" aria-hidden="true" />
                        Concentrare &gt; {formatNumber(exposure.maxSectorLimitPercent, 0)}%
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <SectorRadarChart
                  sectors={exposure.sectors}
                  maxSectorLimitPercent={exposure.maxSectorLimitPercent}
                  selectedSector={activeSector?.sector ?? null}
                  onSelectSector={(name) => setSelectedSectorName(name)}
                />
              )}
            </div>

            {/* Panou dreapta: defalcare pe sectoare & industrii pentru sectorul selectat */}
            <div className="flex flex-col justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 xl:col-span-5 dark:border-slate-800 dark:bg-slate-950/40">
              {activeSector ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Sector selectat
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeSector.sector}
                      </h3>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={`text-sm font-bold ${
                          activeSector.exceedsLimit
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatNumber(activeSector.weightPercent, 1)}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatMoney(activeSector.valueDisplay, summary.displayCurrency, 0)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Industrii în {activeSector.sector} ({activeSector.industries.length})
                    </div>
                    <div className="space-y-2.5">
                      {activeSector.industries.map((ind) => {
                        const relWidth =
                          activeSector.weightPercent > 0
                            ? Math.min(100, (ind.weightPercent / activeSector.weightPercent) * 100)
                            : 0;
                        return (
                          <div key={`${ind.sector}-${ind.industry}`} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {ind.industry}
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                                {formatNumber(ind.weightPercent, 1)}% ·{' '}
                                {formatMoney(ind.valueDisplay, summary.displayCurrency, 0)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  activeSector.exceedsLimit ? 'bg-amber-500' : 'bg-blue-600'
                                }`}
                                style={{ width: `${Math.max(4, relWidth)}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {ind.tickers.map((ticker) => (
                                <button
                                  key={ticker}
                                  type="button"
                                  onClick={() => onInspectCompany(ticker)}
                                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-600 transition-colors hover:border-blue-400 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400 dark:hover:bg-blue-950/50"
                                >
                                  {ticker}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Listă rapidă sectoare */}
              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Toate sectoarele ({exposure.sectors.length})
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {exposure.sectors.map((sec) => {
                    const selected = activeSector?.sector === sec.sector;
                    return (
                      <button
                        key={sec.sector}
                        type="button"
                        onClick={() => setSelectedSectorName(sec.sector)}
                        className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                          selected
                            ? 'border-blue-500 bg-blue-50/70 text-slate-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-slate-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{sec.sector}</span>
                        <span
                          className={`shrink-0 font-mono font-semibold tabular-nums ${
                            sec.exceedsLimit ? 'text-amber-600 dark:text-amber-400' : ''
                          }`}
                        >
                          {formatNumber(sec.weightPercent, 1)}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Mesaj sumar risc concentrare */}
          {exposure.overweightSectorsCount > 0 ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span>
                Risc de concentrare sectorială detectat:{' '}
                {exposure.sectors
                  .filter((s) => s.exceedsLimit)
                  .map((s) => `${s.sector} (${formatNumber(s.weightPercent, 1)}%)`)
                  .join(', ')}{' '}
                depășesc pragul configurat de {formatNumber(exposure.maxSectorLimitPercent, 0)}%.
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg border border-green-200 bg-green-50/70 p-3 text-xs text-green-900 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Niciun sector nu depășește limita de concentrare de {formatNumber(exposure.maxSectorLimitPercent, 0)}%, iar capitalul este distribuit în {exposure.industryCount} industrii distincte.
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
