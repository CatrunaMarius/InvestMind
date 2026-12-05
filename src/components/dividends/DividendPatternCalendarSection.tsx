/**
 * Calendar interactiv Ex-Dividend și Plăți pe baza tiparelor istorice ale companiilor din portofoliu.
 * Combină datele oficiale anunțate cu proiectarea zilelor probabile din istoricul plăților.
 */
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import type {
  CompanyProfile,
  CurrencyCode,
  DividendPatternDateMarker,
  DividendTaxConfig,
  PortfolioPosition,
} from '../../types/finance';
import {
  buildHistoricalPatternDividendCalendar,
  MONTH_NAMES_RO,
} from '../../utils/dividendCalc';
import { formatDateRo, formatMoney } from '../../utils/formatters';
import { ExplanationTrigger } from '../common/ExplanationTrigger';

interface DividendPatternCalendarSectionProps {
  positions: PortfolioPosition[];
  companiesByTicker: Record<string, CompanyProfile>;
  displayCurrency: CurrencyCode;
  taxConfig: DividendTaxConfig;
  commissionPercent?: number;
  onSelectTicker: (ticker: string) => void;
  onExplain?: (termId: string, currentValueText?: string) => void;
}

type MarkerTypeFilter = 'all' | 'ex_dividend' | 'payment';

interface CalendarMonthBucket {
  ym: string;
  year: number;
  monthIndex: number; // 1..12
  label: string;
  shortLabel: string;
}

const WEEKDAY_HEADERS_RO = ['Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm', 'Dum'];
const SHORT_MONTHS_RO = [
  'Ian',
  'Feb',
  'Mar',
  'Apr',
  'Mai',
  'Iun',
  'Iul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function buildMonthBuckets(startYear = 2026, startMonth1 = 12, count = 13): CalendarMonthBucket[] {
  const list: CalendarMonthBucket[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(startYear, startMonth1 - 1 + i, 15));
    const year = d.getUTCFullYear();
    const monthIndex = d.getUTCMonth() + 1;
    const ym = `${year}-${String(monthIndex).padStart(2, '0')}`;
    list.push({
      ym,
      year,
      monthIndex,
      label: `${MONTH_NAMES_RO[monthIndex - 1]} ${year}`,
      shortLabel: `${SHORT_MONTHS_RO[monthIndex - 1]} ${String(year).slice(-2)}`,
    });
  }
  return list;
}

export function DividendPatternCalendarSection({
  positions,
  companiesByTicker,
  displayCurrency,
  taxConfig,
  commissionPercent = 0,
  onSelectTicker,
  onExplain,
}: DividendPatternCalendarSectionProps) {
  const monthBuckets = useMemo(() => buildMonthBuckets(2026, 12, 13), []);
  const [activeMonthIdx, setActiveMonthIdx] = useState<number>(0);
  const [typeFilter, setTypeFilter] = useState<MarkerTypeFilter>('all');
  const [selectedDateIso, setSelectedDateIso] = useState<string>('');

  const allMarkers = useMemo(
    () =>
      buildHistoricalPatternDividendCalendar(
        positions,
        companiesByTicker,
        displayCurrency,
        taxConfig,
        commissionPercent,
        '2026-12-01',
        12,
      ),
    [positions, companiesByTicker, displayCurrency, taxConfig, commissionPercent],
  );

  const filteredMarkers = useMemo(() => {
    if (typeFilter === 'all') return allMarkers;
    return allMarkers.filter((m) => m.type === typeFilter);
  }, [allMarkers, typeFilter]);

  const activeMonth = monthBuckets[activeMonthIdx] ?? monthBuckets[0];

  const monthMarkers = useMemo(
    () => filteredMarkers.filter((m) => m.date.startsWith(activeMonth.ym)),
    [filteredMarkers, activeMonth.ym],
  );

  // Selectează automat prima zi cu eveniment din luna activă când se schimbă luna/filtrul
  useEffect(() => {
    if (
      selectedDateIso &&
      selectedDateIso.startsWith(activeMonth.ym) &&
      monthMarkers.some((m) => m.date === selectedDateIso)
    ) {
      return;
    }
    const firstEventDate = monthMarkers[0]?.date ?? `${activeMonth.ym}-01`;
    setSelectedDateIso(firstEventDate);
  }, [activeMonth.ym, monthMarkers, selectedDateIso]);

  const markersByDate = useMemo(() => {
    const map: Record<string, DividendPatternDateMarker[]> = {};
    for (const m of monthMarkers) {
      if (!map[m.date]) map[m.date] = [];
      map[m.date].push(m);
    }
    return map;
  }, [monthMarkers]);

  const monthCountsByYm = useMemo(() => {
    const counts: Record<string, { ex: number; pay: number }> = {};
    for (const b of monthBuckets) counts[b.ym] = { ex: 0, pay: 0 };
    for (const m of allMarkers) {
      const ym = m.date.slice(0, 7);
      if (!counts[ym]) continue;
      if (m.type === 'ex_dividend') counts[ym].ex += 1;
      else counts[ym].pay += 1;
    }
    return counts;
  }, [allMarkers, monthBuckets]);

  // Construiește celulele grilei lunare (Luni = 0 .. Duminică = 6)
  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(
      Date.UTC(activeMonth.year, activeMonth.monthIndex - 1, 1),
    );
    const jsDow = firstDayUtc.getUTCDay(); // 0=Dum..6=Sam
    const leadingEmpty = (jsDow + 6) % 7;
    const daysInMonth = new Date(
      Date.UTC(activeMonth.year, activeMonth.monthIndex, 0),
    ).getUTCDate();

    const cells: Array<{
      key: string;
      day: number | null;
      dateIso: string | null;
      isWeekend: boolean;
      markers: DividendPatternDateMarker[];
    }> = [];

    for (let i = 0; i < leadingEmpty; i++) {
      cells.push({
        key: `lead-${i}`,
        day: null,
        dateIso: null,
        isWeekend: false,
        markers: [],
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateIso = `${activeMonth.ym}-${String(day).padStart(2, '0')}`;
      const colIdx = (leadingEmpty + day - 1) % 7;
      cells.push({
        key: dateIso,
        day,
        dateIso,
        isWeekend: colIdx >= 5,
        markers: markersByDate[dateIso] ?? [],
      });
    }

    const trailing = (7 - (cells.length % 7)) % 7;
    for (let i = 0; i < trailing; i++) {
      cells.push({
        key: `trail-${i}`,
        day: null,
        dateIso: null,
        isWeekend: false,
        markers: [],
      });
    }

    return cells;
  }, [activeMonth.year, activeMonth.monthIndex, activeMonth.ym, markersByDate]);

  const monthExCount = monthMarkers.filter((m) => m.type === 'ex_dividend').length;
  const monthPayCount = monthMarkers.filter((m) => m.type === 'payment').length;
  const monthEstimatedPayNet = useMemo(
    () =>
      allMarkers
        .filter((m) => m.date.startsWith(activeMonth.ym) && m.type === 'payment')
        .reduce((sum, m) => sum + m.estimatedNetDisplay, 0),
    [allMarkers, activeMonth.ym],
  );

  const selectedDayMarkers = markersByDate[selectedDateIso] ?? [];

  return (
    <section
      aria-label="Calendar estimat Ex-Dividend și Plăți pe tipar istoric"
      data-testid="dividend-pattern-calendar"
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Antet */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start dark:border-slate-800">
        <div>
          <div className="flex items-center gap-1.5">
            <CalendarDays
              className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Calendar Ex-Dividend &amp; Plăți (tipare istorice)
            </h2>
            <ExplanationTrigger
              termId="dividendCalendar"
              label="Calendar Ex-Dividend și Plăți pe tipar istoric"
              valueText={`${allMarkers.length} date estimate`}
              onExplain={onExplain}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Marchează vizual zilele așteptate ex-dividend și de plată pentru deținerile curente pe baza tiparelor istorice ale companiilor (decalaj ex-date / pay-date și ziua mediană din lună), completate cu datele deja anunțate oficial.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filtru tip eveniment calendar dividende"
          className="inline-flex shrink-0 flex-wrap items-center gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            aria-pressed={typeFilter === 'all'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              typeFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Toate ({allMarkers.length})
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('ex_dividend')}
            aria-pressed={typeFilter === 'ex_dividend'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              typeFilter === 'ex_dividend'
                ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Ex-dividend
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('payment')}
            aria-pressed={typeFilter === 'payment'}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              typeFilter === 'payment'
                ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Plăți
          </button>
        </div>
      </div>

      {allMarkers.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Nu există dețineri plătitoare de dividende pentru a proiecta calendarul.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adaugă companii sau ETF-uri cu dividend în portofoliul activ pentru a vizualiza datele estimate ex-dividend și de plată.
          </p>
        </div>
      ) : (
        <>
          {/* Selector rapid pe 13 luni */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {monthBuckets.map((bucket, idx) => {
              const count = monthCountsByYm[bucket.ym] ?? { ex: 0, pay: 0 };
              const isActive = idx === activeMonthIdx;
              const total = count.ex + count.pay;
              return (
                <button
                  key={bucket.ym}
                  type="button"
                  onClick={() => setActiveMonthIdx(idx)}
                  aria-pressed={isActive}
                  className={`flex min-h-[36px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span>{bucket.shortLabel}</span>
                  {total > 0 ? (
                    <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                      {count.ex > 0 ? `${count.ex}E` : ''}
                      {count.ex > 0 && count.pay > 0 ? '/' : ''}
                      {count.pay > 0 ? `${count.pay}P` : ''}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Bară navigare lună curentă + sumar lună */}
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveMonthIdx((prev) => Math.max(0, prev - 1))}
                disabled={activeMonthIdx === 0}
                aria-label="Luna anterioară"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <h3
                data-testid="dividend-pattern-calendar-month-title"
                className="min-w-[140px] text-center text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                {activeMonth.label}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setActiveMonthIdx((prev) => Math.min(monthBuckets.length - 1, prev + 1))
                }
                disabled={activeMonthIdx === monthBuckets.length - 1}
                aria-label="Luna următoare"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-blue-700 dark:text-blue-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                {monthExCount} Ex-dividend
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                {monthPayCount === 1 ? '1 Plată' : `${monthPayCount} Plăți`}
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                Net estimat în lună: {formatMoney(monthEstimatedPayNet, displayCurrency)}
              </span>
            </div>
          </div>

          {/* Grilă calendar + panou lateral detalii */}
          <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Grila pe 7 zile */}
            <div className="xl:col-span-8">
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {WEEKDAY_HEADERS_RO.map((w) => (
                  <div key={w} className="py-1.5">
                    {w}
                  </div>
                ))}
              </div>

              <div
                data-testid="dividend-pattern-calendar-grid"
                className="grid grid-cols-7 gap-1"
              >
                {calendarCells.map((cell) => {
                  if (!cell.day || !cell.dateIso) {
                    return (
                      <div
                        key={cell.key}
                        aria-hidden="true"
                        className="min-h-[58px] rounded-md border border-slate-100 bg-slate-50/40 sm:min-h-[76px] dark:border-slate-800/60 dark:bg-slate-900/30"
                      />
                    );
                  }

                  const isSelected = selectedDateIso === cell.dateIso;
                  const visibleMarkers = cell.markers.slice(0, 2);
                  const hiddenCount = cell.markers.length - visibleMarkers.length;

                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => setSelectedDateIso(cell.dateIso!)}
                      aria-label={`Ziua ${cell.day} ${activeMonth.label}, ${cell.markers.length} evenimente`}
                      aria-pressed={isSelected}
                      className={`flex min-h-[58px] flex-col items-stretch justify-start rounded-md border p-1 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600 sm:min-h-[76px] sm:p-1.5 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-950/35 dark:ring-blue-400'
                          : cell.markers.length > 0
                            ? 'border-slate-300 bg-white hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-600'
                            : cell.isWeekend
                              ? 'border-slate-200/70 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800/80 dark:bg-slate-900/40'
                              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums sm:text-xs ${
                            isSelected
                              ? 'text-blue-700 dark:text-blue-300'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {cell.markers.length > 0 ? (
                          <span className="font-mono text-[9px] tabular-nums text-slate-400 sm:text-[10px] dark:text-slate-500">
                            {cell.markers.length}
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1 flex flex-col gap-0.5 sm:gap-1">
                        {visibleMarkers.map((m) => (
                          <span
                            key={m.id}
                            className={`truncate rounded-sm border px-0.5 py-0.5 font-mono text-[9px] font-semibold leading-tight sm:px-1 sm:text-[10px] ${
                              m.type === 'ex_dividend'
                                ? 'border-blue-200 bg-blue-100/90 text-blue-800 dark:border-blue-800 dark:bg-blue-950/80 dark:text-blue-200'
                                : 'border-emerald-200 bg-emerald-100/90 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200'
                            }`}
                          >
                            <span className="hidden sm:inline">
                              {m.type === 'ex_dividend' ? 'EX' : 'PL'} ·{' '}
                            </span>
                            {m.ticker}
                          </span>
                        ))}
                        {hiddenCount > 0 ? (
                          <span className="px-0.5 font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            +{hiddenCount}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded-sm border border-blue-200 bg-blue-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-blue-800 dark:border-blue-800 dark:bg-blue-950/80 dark:text-blue-200">
                    EX
                  </span>
                  Ultima zi înainte de ex-dividend (deținere necesară anterior)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded-sm border border-emerald-200 bg-emerald-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200">
                    PL
                  </span>
                  Dată estimată de încasare dividend
                </span>
              </div>
            </div>

            {/* Panou detalii zi selectată + listă cronologică lună */}
            <aside
              data-testid="dividend-pattern-calendar-details"
              className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4 xl:col-span-4 dark:border-slate-800 dark:bg-slate-900/50"
            >
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Evenimente în data selectată
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {selectedDateIso ? formatDateRo(selectedDateIso) : activeMonth.label}
                </div>

                {selectedDayMarkers.length === 0 ? (
                  <p className="mt-2 rounded-md border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Niciun eveniment ex-dividend sau de plată pe această zi. Selectează o zi marcată sau consultă lista completă a lunii de mai jos.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2.5">
                    {selectedDayMarkers.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectTicker(m.ticker)}
                              className="font-mono text-sm font-bold text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {m.ticker}
                            </button>
                            <div className="truncate text-xs text-slate-600 dark:text-slate-300">
                              {m.companyName}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                m.type === 'ex_dividend'
                                  ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                              }`}
                            >
                              {m.type === 'ex_dividend' ? 'Ex-dividend' : 'Plată'}
                            </span>
                            <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {m.confidence === 'anuntat' ? 'Anunțat' : 'Tipar istoric'}
                            </span>
                          </div>
                        </div>

                        <p className="mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                          {m.basisRo}
                        </p>

                        <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
                          <span className="text-slate-500 dark:text-slate-400">
                            {m.type === 'payment' ? 'Încasare netă est.' : 'Dividend aferent net'}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatMoney(m.estimatedNetDisplay, displayCurrency)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Lista cronologică a lunii active */}
              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span>Toate datele din {activeMonth.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {monthMarkers.length}
                  </span>
                </div>

                {monthMarkers.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Nicio dată ex-dividend sau de plată estimată în această lună pentru filtrul curent.
                  </p>
                ) : (
                  <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {monthMarkers.map((m) => {
                      const isDayActive = m.date === selectedDateIso;
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedDateIso(m.date)}
                            className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors ${
                              isDayActive
                                ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="w-11 shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-400">
                                {String(m.dayOfMonth).padStart(2, '0')}.{String(m.monthIndex).padStart(2, '0')}
                              </span>
                              <span
                                className={`shrink-0 rounded-sm px-1 py-0.5 font-mono text-[10px] font-semibold ${
                                  m.type === 'ex_dividend'
                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200'
                                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                }`}
                              >
                                {m.type === 'ex_dividend' ? 'EX' : 'PL'}
                              </span>
                              <span className="truncate font-mono font-bold text-slate-900 dark:text-slate-100">
                                {m.ticker}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-slate-700 dark:text-slate-300">
                              {formatMoney(m.estimatedNetDisplay, displayCurrency)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
