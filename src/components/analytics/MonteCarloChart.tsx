/**
 * Grafic SVG pentru simularea Monte Carlo cu benzi de încredere:
 * - P10–P90 (interval exterior 80%)
 * - P25–P75 (interval intercuartil 50%)
 * - P50 (mediană) și linia contribuțiilor cumulate
 */
import { useState } from 'react';
import type { CurrencyCode, MonteCarloYearPoint } from '../../types/finance';
import { formatMoney } from '../../utils/formatters';

interface MonteCarloChartProps {
  points: MonteCarloYearPoint[];
  currency: CurrencyCode;
}

export function MonteCarloChart({ points, currency }: MonteCarloChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="flex h-60 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
        Date insuficiente pentru simulare.
      </div>
    );
  }

  const width = 700;
  const height = 260;
  const padLeft = 14;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = points.flatMap((p) => [p.p10, p.p90, p.contributed]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = rawMax - rawMin || 1;
  const minVal = Math.max(0, rawMin - span * 0.04);
  const maxVal = rawMax + span * 0.06;

  const toX = (i: number) => padLeft + (i / (points.length - 1)) * plotW;
  const toY = (v: number) => padTop + ((maxVal - v) / (maxVal - minVal || 1)) * plotH;

  const buildBandPath = (upperKey: 'p90' | 'p75', lowerKey: 'p10' | 'p25') => {
    const top = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p[upperKey]).toFixed(1)}`).join(' ');
    const bottom = [...points]
      .reverse()
      .map((p, revIdx) => {
        const origIdx = points.length - 1 - revIdx;
        return `L ${toX(origIdx).toFixed(1)} ${toY(p[lowerKey]).toFixed(1)}`;
      })
      .join(' ');
    return `${top} ${bottom} Z`;
  };

  const p50Path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.p50).toFixed(1)}`)
    .join(' ');
  const contribPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.contributed).toFixed(1)}`)
    .join(' ');

  const activeIdx = hoverIdx !== null ? Math.min(points.length - 1, Math.max(0, hoverIdx)) : points.length - 1;
  const active = points[activeIdx];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Anul {active.year}
          </span>
          <span className="tabular-nums">
            P10 (pesimist):{' '}
            <strong className="font-mono text-slate-800 dark:text-slate-200">
              {formatMoney(active.p10, currency, 0)}
            </strong>
          </span>
          <span className="tabular-nums">
            P50 (mediană):{' '}
            <strong className="font-mono text-blue-600 dark:text-blue-400">
              {formatMoney(active.p50, currency, 0)}
            </strong>
          </span>
          <span className="tabular-nums">
            P90 (optimist):{' '}
            <strong className="font-mono text-sky-600 dark:text-sky-400">
              {formatMoney(active.p90, currency, 0)}
            </strong>
          </span>
          <span className="tabular-nums">
            Contribuții:{' '}
            <strong className="font-mono text-slate-500 dark:text-slate-400">
              {formatMoney(active.contributed, currency, 0)}
            </strong>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Simulare Monte Carlo intervale de încredere"
        onMouseLeave={() => setHoverIdx(null)}
      >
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

        {/* Bandă P10-P90 */}
        <path d={buildBandPath('p90', 'p10')} fill="#3b82f6" fillOpacity="0.12" />
        {/* Bandă P25-P75 */}
        <path d={buildBandPath('p75', 'p25')} fill="#2563eb" fillOpacity="0.2" />

        {/* Contribuții totale */}
        <path
          d={contribPath}
          fill="none"
          stroke="#64748b"
          strokeWidth="1.75"
          strokeDasharray="5 4"
        />

        {/* Mediană P50 */}
        <path d={p50Path} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinejoin="round" />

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
          cy={toY(active.p50)}
          r="4.5"
          fill="#2563eb"
          stroke="#ffffff"
          strokeWidth="2"
        />

        <text
          x={padLeft}
          y={height - 6}
          fontSize="11"
          fill="currentColor"
          className="font-mono text-slate-400 dark:text-slate-500"
        >
          Anul 0
        </text>
        <text
          x={width - padRight}
          y={height - 6}
          textAnchor="end"
          fontSize="11"
          fill="currentColor"
          className="font-mono text-slate-400 dark:text-slate-500"
        >
          Anul {points[points.length - 1].year}
        </text>

        {points.map((_, idx) => {
          const sliceW = plotW / points.length;
          return (
            <rect
              key={idx}
              x={padLeft + idx * sliceW}
              y={0}
              width={sliceW}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoverIndexSafe(idx)}
            />
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
          Mediană (P50)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-500/35" aria-hidden="true" />
          Interval 50% (P25–P75)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-500/15" aria-hidden="true" />
          Interval 80% (P10–P90)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3 border-t-2 border-dashed border-slate-500" aria-hidden="true" />
          Capital contribuit
        </span>
      </div>
    </div>
  );

  function setHoverIndexSafe(idx: number) {
    setHoverIdx(idx);
  }
}
