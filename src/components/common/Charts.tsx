/**
 * Grafice SVG responsive și interactive pentru dashboard-ul financiar InvestMind:
 * - Grafic linie/arie cu hover tooltip (evoluție portofoliu și istoric preț companie)
 * - Grafic bare alocare (companii, sectoare, țări)
 * - Grafic situații financiare pe 4-5 ani
 * - Grafic comparativ DRIP (cu reinvestire vs fără reinvestire)
 */
import { useState } from 'react';
import type {
  AllocationSlice,
  AnnualFinancialRow,
  CurrencyCode,
  DripYearRow,
} from '../../types/finance';
import { formatDateRo, formatMoney, formatNumber } from '../../utils/formatters';

interface LineSeriesPoint {
  label: string;
  primary: number;
  secondary?: number;
}

interface InteractiveLineChartProps {
  points: LineSeriesPoint[];
  currency: CurrencyCode;
  primaryLabel: string;
  secondaryLabel?: string;
  height?: number;
  emptyText?: string;
}

export function InteractiveLineChart({
  points,
  currency,
  primaryLabel,
  secondaryLabel,
  height = 220,
  emptyText = 'Date indisponibile pentru grafic.',
}: InteractiveLineChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const width = 680;
  const padLeft = 14;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = points.flatMap((p) =>
    p.secondary !== undefined ? [p.primary, p.secondary] : [p.primary],
  );
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = rawMax - rawMin || rawMax * 0.1 || 1;
  const minVal = rawMin - span * 0.08;
  const maxVal = rawMax + span * 0.08;

  const toX = (idx: number) => padLeft + (idx / (points.length - 1)) * plotW;
  const toY = (val: number) => padTop + ((maxVal - val) / (maxVal - minVal || 1)) * plotH;

  const primaryPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.primary).toFixed(1)}`)
    .join(' ');

  const areaPath = `${primaryPath} L ${toX(points.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const hasSecondary = points.some((p) => p.secondary !== undefined);
  const secondaryPath = hasSecondary
    ? points
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.secondary ?? p.primary).toFixed(1)}`)
        .join(' ')
    : '';

  const activeIdx = hoverIndex !== null ? Math.min(points.length - 1, Math.max(0, hoverIndex)) : points.length - 1;
  const activePoint = points[activeIdx];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="font-medium text-slate-900 dark:text-slate-100">{activePoint.label}</span>
          <span className="tabular-nums">
            {primaryLabel}:{' '}
            <strong className="font-mono text-blue-600 dark:text-blue-400">
              {formatMoney(activePoint.primary, currency)}
            </strong>
          </span>
          {secondaryLabel && activePoint.secondary !== undefined ? (
            <span className="tabular-nums">
              {secondaryLabel}:{' '}
              <strong className="font-mono text-slate-700 dark:text-slate-300">
                {formatMoney(activePoint.secondary, currency)}
              </strong>
            </span>
          ) : null}
        </div>
        <span className="text-slate-400 dark:text-slate-500">Mișcă cursorul peste grafic</span>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full overflow-visible"
          role="img"
          aria-label={primaryLabel}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id="investmindAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75].map((ratio) => {
            const y = padTop + plotH * ratio;
            return (
              <line
                key={ratio}
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
            );
          })}

          <path d={areaPath} fill="url(#investmindAreaGrad)" />

          {hasSecondary ? (
            <path
              d={secondaryPath}
              fill="none"
              stroke="#64748b"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          ) : null}

          <path d={primaryPath} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinejoin="round" />

          {/* Punct activ */}
          <line
            x1={toX(activeIdx)}
            x2={toX(activeIdx)}
            y1={padTop}
            y2={padTop + plotH}
            stroke="#94a3b8"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle
            cx={toX(activeIdx)}
            cy={toY(activePoint.primary)}
            r="4.5"
            fill="#2563eb"
            stroke="#ffffff"
            strokeWidth="2"
          />

          {/* Etichete axă X */}
          <text
            x={padLeft}
            y={height - 6}
            fontSize="11"
            fill="currentColor"
            className="text-slate-400 dark:text-slate-500 font-mono"
          >
            {points[0].label}
          </text>
          <text
            x={width - padRight}
            y={height - 6}
            textAnchor="end"
            fontSize="11"
            fill="currentColor"
            className="text-slate-400 dark:text-slate-500 font-mono"
          >
            {points[points.length - 1].label}
          </text>

          {/* Zone invizibile de hover pentru precizie */}
          {points.map((_, idx) => {
            const sliceW = plotW / points.length;
            const x = padLeft + idx * sliceW;
            return (
              <rect
                key={idx}
                x={x}
                y={0}
                width={sliceW}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(idx)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

const SLICE_COLORS = [
  '#2563eb',
  '#0ea5e9',
  '#6366f1',
  '#14b8a6',
  '#f59e0b',
  '#64748b',
  '#8b5cf6',
];

interface AllocationBarListProps {
  slices: AllocationSlice[];
  currency: CurrencyCode;
  emptyText?: string;
}

export function AllocationBarList({
  slices,
  currency,
  emptyText = 'Nu există poziții pentru afișarea alocării.',
}: AllocationBarListProps) {
  if (slices.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{emptyText}</p>
    );
  }

  return (
    <div className="space-y-3">
      {/* Bară segmentată */}
      <div className="flex h-3 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
        {slices.map((s, idx) => (
          <div
            key={s.label}
            title={`${s.label}: ${formatNumber(s.percent, 1)}%`}
            style={{
              width: `${Math.max(2, s.percent)}%`,
              backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length],
            }}
          />
        ))}
      </div>

      {/* Listă detaliată cu cifre aliniate tabular */}
      <div className="space-y-2">
        {slices.map((s, idx) => (
          <div key={s.label} className="flex items-center justify-between gap-3 text-sm">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-xs"
                style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                aria-hidden="true"
              />
              <span className="truncate text-slate-700 dark:text-slate-200">{s.label}</span>
            </div>
            <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">
                {formatMoney(s.value, currency, 0)}
              </span>
              <span className="w-12 text-right font-semibold text-slate-900 dark:text-slate-100">
                {formatNumber(s.percent, 1)}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface FinancialsChartProps {
  rows: AnnualFinancialRow[];
  currency: CurrencyCode;
}

export function FinancialsChart({ rows, currency }: FinancialsChartProps) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
        Situațiile financiare anuale sunt indisponibile.
      </p>
    );
  }

  const maxVal = Math.max(
    1,
    ...rows.flatMap((r) => [
      Math.max(0, r.revenue ?? 0),
      Math.max(0, r.netIncome ?? 0),
      Math.max(0, r.freeCashFlow ?? 0),
    ]),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
          Venituri (mil. {currency})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-sky-500" aria-hidden="true" />
          Profit net (mil. {currency})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" aria-hidden="true" />
          Free Cash Flow (mil. {currency})
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {rows.map((row) => {
          const revH = row.revenue !== null ? Math.max(4, (Math.max(0, row.revenue) / maxVal) * 110) : 0;
          const incH = row.netIncome !== null ? Math.max(4, (Math.max(0, row.netIncome) / maxVal) * 110) : 0;
          const fcfH = row.freeCashFlow !== null ? Math.max(4, (Math.max(0, row.freeCashFlow) / maxVal) * 110) : 0;

          return (
            <div
              key={row.year}
              className="flex flex-col justify-end rounded-lg border border-slate-200 p-3 dark:border-slate-800"
            >
              <div className="flex h-32 items-end justify-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <div
                  className="w-4 rounded-t-xs bg-blue-600 transition-all"
                  style={{ height: `${revH}px` }}
                  title={`Venituri ${row.year}: ${row.revenue ?? 'indisponibil'}`}
                />
                <div
                  className="w-4 rounded-t-xs bg-sky-500 transition-all"
                  style={{ height: `${incH}px` }}
                  title={`Profit net ${row.year}: ${row.netIncome ?? 'indisponibil'}`}
                />
                <div
                  className="w-4 rounded-t-xs bg-indigo-500 transition-all"
                  style={{ height: `${fcfH}px` }}
                  title={`FCF ${row.year}: ${row.freeCashFlow ?? 'indisponibil'}`}
                />
              </div>
              <div className="mt-2 text-center font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                {row.year}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface DripChartProps {
  rows: DripYearRow[];
  currency: CurrencyCode;
}

export function DripComparisonChart({ rows, currency }: DripChartProps) {
  const points: LineSeriesPoint[] = rows.map((r) => ({
    label: `Anul ${r.year}`,
    primary: r.withDripValue,
    secondary: r.withoutDripValue,
  }));

  return (
    <InteractiveLineChart
      points={points}
      currency={currency}
      primaryLabel="Cu reinvestire (DRIP)"
      secondaryLabel="Fără reinvestire"
      height={240}
      emptyText="Completează parametrii pentru simularea DRIP."
    />
  );
}

export function formatHistoryChartPoints(
  series: Array<{ date: string; close: number }>,
): LineSeriesPoint[] {
  return series.map((pt) => ({
    label: formatDateRo(pt.date),
    primary: pt.close,
  }));
}
