/**
 * Provideri macroeconomici cu cache TTL și protecție de rată:
 * 1. ReferenceMacroProvider — set local calibrat pe seriile oficiale FRED, BCE, Eurostat, BNR, INS.
 * 2. OfficialLiveMacroProvider — apelează proxy-ul server-side `/api/macro/snapshot` (fără chei în frontend)
 *    pentru BNR, BCE Data Portal, Eurostat și FRED CSV, cu fallback transparent la valorile de referință.
 */
import {
  BASELINE_ECONOMIC_CALENDAR,
  BASELINE_MACRO_INDICATORS,
  MACRO_BASELINE_SOURCE_STATUSES,
} from '../../data/macroBaseline';
import type { MacroIndicator, MacroSnapshot, MacroSourceStatus } from '../../types/finance';
import { RateLimitGuard, TtlCache } from '../dataProvider/cacheAndRateLimit';
import type { IMacroProvider, MacroProviderMetadata } from './IMacroProvider';

const macroCache = new TtlCache(15 * 60 * 1000); // 15 minute cache pentru indicatorii macro
const macroRateGuard = new RateLimitGuard(20, 60_000);

function cloneBaselineSnapshot(fromCache: boolean): MacroSnapshot {
  return {
    providerId: 'reference',
    providerLabel: 'Date calibrate oficial (FRED · BCE · Eurostat · BNR · INS)',
    fetchedAt: '2026-12-03T10:30:00Z',
    fromCache,
    sourceStatuses: MACRO_BASELINE_SOURCE_STATUSES.map((s) => ({ ...s })),
    indicators: BASELINE_MACRO_INDICATORS.map((ind) => ({
      ...ind,
      history: ind.history.map((pt) => ({ ...pt })),
    })),
    calendar: BASELINE_ECONOMIC_CALENDAR.map((ev) => ({ ...ev })),
  };
}

export class ReferenceMacroProvider implements IMacroProvider {
  readonly metadata: MacroProviderMetadata = {
    id: 'reference',
    label: 'Referință oficială (FRED / BCE / Eurostat / BNR / INS)',
    description:
      'Set de referință determinist cu serii istorice de 18 luni și date de publicare aliniate instituțiilor oficiale.',
  };

  async fetchMacroSnapshot(forceRefresh = false): Promise<MacroSnapshot> {
    const cacheKey = 'macro:reference:snapshot';
    if (!forceRefresh) {
      const cached = macroCache.get<MacroSnapshot>(cacheKey);
      if (cached) {
        return { ...cached.value, fromCache: true };
      }
    }
    const fresh = cloneBaselineSnapshot(false);
    macroCache.set(cacheKey, fresh);
    return fresh;
  }
}

interface ServerMacroOverride {
  id: string;
  latestValue: number;
  publishedAt: string;
  periodLabel?: string;
  source?: string;
}

interface ServerMacroResponse {
  fetchedAt?: string;
  sourceStatuses?: MacroSourceStatus[];
  overrides?: ServerMacroOverride[];
}

export function mergeMacroOverrides(
  base: MacroSnapshot,
  payload: ServerMacroResponse,
): MacroSnapshot {
  const overrideMap = new Map<string, ServerMacroOverride>();
  for (const ov of payload.overrides ?? []) {
    if (ov && typeof ov.id === 'string' && typeof ov.latestValue === 'number' && Number.isFinite(ov.latestValue)) {
      overrideMap.set(ov.id, ov);
    }
  }

  const indicators: MacroIndicator[] = base.indicators.map((ind) => {
    const ov = overrideMap.get(ind.id);
    if (!ov) return ind;
    const nextHistory = ind.history.map((pt) => ({ ...pt }));
    if (nextHistory.length > 0) {
      const last = nextHistory[nextHistory.length - 1];
      if (last.date === ov.publishedAt.slice(0, 10)) {
        last.value = ov.latestValue;
      } else {
        nextHistory.push({ date: ov.publishedAt.slice(0, 10), value: ov.latestValue });
      }
    }
    return {
      ...ind,
      previousValue: ind.latestValue,
      latestValue: ov.latestValue,
      publishedAt: ov.publishedAt.slice(0, 10),
      periodLabel: ov.periodLabel || ind.periodLabel,
      source: ov.source || ind.source,
      history: nextHistory,
      isLiveFetched: true,
    };
  });

  // Recalculează spread-ul 10Y–2Y dacă US 10Y sau US 2Y au fost actualizate live
  const us10y = indicators.find((i) => i.id === 'us_10y');
  const us2y = indicators.find((i) => i.id === 'us_2y');
  const spread = indicators.find((i) => i.id === 'yield_curve_10y_2y');
  if (spread && us10y && us2y && (us10y.isLiveFetched || us2y.isLiveFetched)) {
    spread.latestValue = Number((us10y.latestValue - us2y.latestValue).toFixed(2));
    spread.isLiveFetched = true;
  }

  return {
    providerId: 'official_live',
    providerLabel: 'API-uri oficiale server-side (BNR · BCE · Eurostat · FRED)',
    fetchedAt: payload.fetchedAt || new Date().toISOString(),
    fromCache: false,
    sourceStatuses:
      Array.isArray(payload.sourceStatuses) && payload.sourceStatuses.length > 0
        ? payload.sourceStatuses
        : base.sourceStatuses,
    indicators,
    calendar: base.calendar,
  };
}

export class OfficialLiveMacroProvider implements IMacroProvider {
  readonly metadata: MacroProviderMetadata = {
    id: 'official_live',
    label: 'Flux oficial live (proxy BNR / BCE / FRED / Eurostat)',
    description:
      'Interoghează fluxurile publice oficiale prin serverul InvestMind (cu cache 15 min și fallback sigur la referință).',
  };

  async fetchMacroSnapshot(forceRefresh = false): Promise<MacroSnapshot> {
    const cacheKey = 'macro:official_live:snapshot';
    if (!forceRefresh) {
      const cached = macroCache.get<MacroSnapshot>(cacheKey);
      if (cached) {
        return { ...cached.value, fromCache: true };
      }
    }

    macroRateGuard.consume('Date Macro Oficiale');
    const baseline = cloneBaselineSnapshot(false);

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(
          `/api/macro/snapshot${forceRefresh ? '?refresh=1' : ''}`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const payload = (await res.json()) as ServerMacroResponse;
        const merged = mergeMacroOverrides(baseline, payload);
        macroCache.set(cacheKey, merged);
        return merged;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      const fallback: MacroSnapshot = {
        ...baseline,
        providerId: 'official_live',
        providerLabel:
          'Flux oficial (fallback la setul de referință FRED · BCE · Eurostat · BNR · INS)',
        fetchedAt: new Date().toISOString(),
        fromCache: false,
      };
      macroCache.set(cacheKey, fallback, 3 * 60 * 1000);
      return fallback;
    }
  }
}
