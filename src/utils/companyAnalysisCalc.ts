/**
 * Calcule pure pentru analiza aprofundată de companie (stil Seeking Alpha):
 * 1. Note pe factori (Evaluare, Creștere, Profitabilitate, Momentum, Revizuiri) cu metodologie transparentă vs. sector.
 * 2. Note pentru dividende (Siguranță, Creștere, Randament, Consecvență).
 * 3. Comparație side-by-side cu companii similare (Peers).
 * 4. Calculatoare interactive de valoare intrinsecă: DCF (2 etape) și DDM (Gordon + 2 etape).
 */
import type {
  AssetType,
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  CurrencyCode,
  DcfValuationInputs,
  DcfValuationResult,
  DdmValuationInputs,
  DdmValuationResult,
  DividendGradeItem,
  DividendGradesAssessment,
  FactorGradeDetail,
  FactorGradesAssessment,
  FactorMetricRow,
  LetterGrade,
} from '../types/finance';
import { calculateDividendSafety } from './dividendCalc';
import { computeLatestRevenueGrowthPercent } from './screenerCalc';
import { formatNumber, formatPercent, UNAVAILABLE_LABEL } from './formatters';

export interface PeerComparisonRow {
  ticker: string;
  name: string;
  isCurrent: boolean;
  assetType: AssetType;
  sector: string;
  currency: CurrencyCode;
  currentPrice: number;
  marketCapBillions: number | null;
  factorGrade: LetterGrade;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  roic: number | null;
  netMargin: number | null;
  debtToEquity: number | null;
  dividendYield: number | null;
  revenueGrowthPercent: number | null;
}

interface SectorBenchmarkProfile {
  pe: number;
  pb: number;
  ps: number;
  peg: number;
  evToEbitda: number;
  revenueGrowth: number;
  epsGrowth: number;
  grossMargin: number;
  operatingMargin: number;
  netMargin: number;
  roe: number;
  roic: number;
  return12M: number;
  return6M: number;
  divYield: number;
  divGrowth5Y: number;
  divStreakYears: number;
}

const DEFAULT_SECTOR_BENCHMARK: SectorBenchmarkProfile = {
  pe: 22.0,
  pb: 3.5,
  ps: 3.2,
  peg: 1.8,
  evToEbitda: 14.0,
  revenueGrowth: 7.0,
  epsGrowth: 9.0,
  grossMargin: 45.0,
  operatingMargin: 18.0,
  netMargin: 14.0,
  roe: 18.0,
  roic: 12.0,
  return12M: 12.0,
  return6M: 6.0,
  divYield: 2.2,
  divGrowth5Y: 6.0,
  divStreakYears: 10,
};

const SECTOR_BENCHMARKS: Record<string, SectorBenchmarkProfile> = {
  Tehnologie: {
    pe: 29.0,
    pb: 8.5,
    ps: 7.2,
    peg: 2.0,
    evToEbitda: 20.5,
    revenueGrowth: 11.5,
    epsGrowth: 15.0,
    grossMargin: 56.0,
    operatingMargin: 28.0,
    netMargin: 22.0,
    roe: 30.0,
    roic: 22.0,
    return12M: 18.0,
    return6M: 8.5,
    divYield: 0.7,
    divGrowth5Y: 9.0,
    divStreakYears: 10,
  },
  Sănătate: {
    pe: 20.5,
    pb: 4.5,
    ps: 3.4,
    peg: 1.9,
    evToEbitda: 14.5,
    revenueGrowth: 5.5,
    epsGrowth: 7.5,
    grossMargin: 64.0,
    operatingMargin: 22.0,
    netMargin: 17.5,
    roe: 21.0,
    roic: 14.0,
    return12M: 8.0,
    return6M: 4.0,
    divYield: 2.6,
    divGrowth5Y: 5.8,
    divStreakYears: 20,
  },
  'Bunuri de consum': {
    pe: 24.5,
    pb: 6.5,
    ps: 4.5,
    peg: 2.7,
    evToEbitda: 17.5,
    revenueGrowth: 4.5,
    epsGrowth: 6.5,
    grossMargin: 53.0,
    operatingMargin: 23.0,
    netMargin: 18.0,
    roe: 28.0,
    roic: 17.0,
    return12M: 9.0,
    return6M: 4.5,
    divYield: 2.7,
    divGrowth5Y: 5.0,
    divStreakYears: 30,
  },
  Imobiliare: {
    pe: 34.0,
    pb: 1.8,
    ps: 8.0,
    peg: 3.0,
    evToEbitda: 17.0,
    revenueGrowth: 8.0,
    epsGrowth: 4.0,
    grossMargin: 75.0,
    operatingMargin: 29.0,
    netMargin: 19.0,
    roe: 7.5,
    roic: 5.0,
    return12M: 7.0,
    return6M: 3.5,
    divYield: 4.8,
    divGrowth5Y: 3.8,
    divStreakYears: 15,
  },
  Financiar: {
    pe: 10.5,
    pb: 1.6,
    ps: 2.6,
    peg: 0.9,
    evToEbitda: 9.0,
    revenueGrowth: 10.0,
    epsGrowth: 11.0,
    grossMargin: 60.0,
    operatingMargin: 42.0,
    netMargin: 27.0,
    roe: 17.5,
    roic: 12.0,
    return12M: 14.0,
    return6M: 7.0,
    divYield: 4.5,
    divGrowth5Y: 8.5,
    divStreakYears: 8,
  },
  Energie: {
    pe: 11.5,
    pb: 1.5,
    ps: 2.4,
    peg: 1.4,
    evToEbitda: 6.5,
    revenueGrowth: 3.5,
    epsGrowth: 4.5,
    grossMargin: 42.0,
    operatingMargin: 26.0,
    netMargin: 18.0,
    roe: 14.5,
    roic: 11.0,
    return12M: 9.5,
    return6M: 4.0,
    divYield: 5.4,
    divGrowth5Y: 4.0,
    divStreakYears: 6,
  },
  'ETF Dividende SUA': {
    pe: 17.5,
    pb: 3.2,
    ps: 2.5,
    peg: 1.8,
    evToEbitda: 13.0,
    revenueGrowth: 6.0,
    epsGrowth: 7.5,
    grossMargin: 48.0,
    operatingMargin: 20.0,
    netMargin: 15.0,
    roe: 19.0,
    roic: 13.0,
    return12M: 10.5,
    return6M: 5.0,
    divYield: 3.1,
    divGrowth5Y: 7.5,
    divStreakYears: 10,
  },
  'ETF Global Acumulare': {
    pe: 20.0,
    pb: 3.0,
    ps: 2.7,
    peg: 1.8,
    evToEbitda: 14.0,
    revenueGrowth: 7.0,
    epsGrowth: 9.0,
    grossMargin: 46.0,
    operatingMargin: 19.0,
    netMargin: 14.0,
    roe: 18.0,
    roic: 12.0,
    return12M: 11.5,
    return6M: 5.5,
    divYield: 1.9,
    divGrowth5Y: 5.5,
    divStreakYears: 5,
  },
};

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function scoreToLetterGrade(score: number | null): LetterGrade {
  if (score === null || !Number.isFinite(score)) return 'indisponibil';
  if (score >= 94) return 'A+';
  if (score >= 87) return 'A';
  if (score >= 80) return 'A-';
  if (score >= 74) return 'B+';
  if (score >= 68) return 'B';
  if (score >= 61) return 'B-';
  if (score >= 55) return 'C+';
  if (score >= 48) return 'C';
  if (score >= 41) return 'C-';
  if (score >= 33) return 'D+';
  if (score >= 24) return 'D';
  return 'F';
}

function scoreLowerIsBetter(value: number | null, benchmark: number): number | null {
  if (value === null || !Number.isFinite(value) || value <= 0 || benchmark <= 0) return null;
  const ratio = value / benchmark;
  // La ratio = 1.0 (egal cu media sectorului) -> scor ~64 (B-/C+)
  // La ratio = 0.65 -> scor ~92 (A)
  // La ratio = 1.6 -> scor ~30 (D)
  return clampScore(100 - ratio * 36);
}

function scoreHigherIsBetter(
  value: number | null,
  benchmark: number,
  sensitivity = 26,
): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const denom = Math.max(2, Math.abs(benchmark));
  const diffRatio = (value - benchmark) / denom;
  return clampScore(64 + diffRatio * sensitivity);
}

function averageOrNull(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function computeSeriesReturnPercent(
  points: Array<{ date: string; close: number }> | undefined,
): number | null {
  if (!points || points.length < 2) return null;
  const first = points[0].close;
  const last = points[points.length - 1].close;
  if (!Number.isFinite(first) || !Number.isFinite(last) || first <= 0) return null;
  return ((last - first) / first) * 100;
}

function getEffectiveSectorBenchmark(
  company: CompanyProfile,
  companiesByTicker: Record<string, CompanyProfile>,
): SectorBenchmarkProfile {
  const staticBench = SECTOR_BENCHMARKS[company.sector] ?? DEFAULT_SECTOR_BENCHMARK;
  const peersInSector = Object.values(companiesByTicker).filter(
    (c) => c.sector === company.sector,
  );
  if (peersInSector.length < 2) return staticBench;

  const avgPe = averageOrNull(peersInSector.map((c) => c.fundamentals.pe));
  const avgPb = averageOrNull(peersInSector.map((c) => c.fundamentals.pb));
  const avgNetMargin = averageOrNull(peersInSector.map((c) => c.fundamentals.netMargin));
  const avgRoe = averageOrNull(peersInSector.map((c) => c.fundamentals.roe));
  const avgRoic = averageOrNull(peersInSector.map((c) => c.fundamentals.roic));
  const avgRevG = averageOrNull(peersInSector.map((c) => computeLatestRevenueGrowthPercent(c)));

  return {
    ...staticBench,
    pe: avgPe !== null ? Number(((staticBench.pe + avgPe) / 2).toFixed(1)) : staticBench.pe,
    pb: avgPb !== null ? Number(((staticBench.pb + avgPb) / 2).toFixed(1)) : staticBench.pb,
    netMargin:
      avgNetMargin !== null
        ? Number(((staticBench.netMargin + avgNetMargin) / 2).toFixed(1))
        : staticBench.netMargin,
    roe: avgRoe !== null ? Number(((staticBench.roe + avgRoe) / 2).toFixed(1)) : staticBench.roe,
    roic: avgRoic !== null ? Number(((staticBench.roic + avgRoic) / 2).toFixed(1)) : staticBench.roic,
    revenueGrowth:
      avgRevG !== null
        ? Number(((staticBench.revenueGrowth + avgRevG) / 2).toFixed(1))
        : staticBench.revenueGrowth,
  };
}

function weightedAverageScore(
  rows: Array<{ weightPercent: number; score: number | null }>,
): number | null {
  let weightedSum = 0;
  let activeWeight = 0;
  for (const r of rows) {
    if (r.score !== null && Number.isFinite(r.score) && r.weightPercent > 0) {
      weightedSum += r.score * r.weightPercent;
      activeWeight += r.weightPercent;
    }
  }
  if (activeWeight <= 0) return null;
  return Math.round(weightedSum / activeWeight);
}

/**
 * Calculează cele 5 note pe factori (Evaluare, Creștere, Profitabilitate, Momentum, Revizuiri)
 * determinist din indicatorii reali ai companiei vs. media sectorului, cu metodologie complet vizibilă.
 */
export function computeFactorGrades(
  company: CompanyProfile,
  companiesByTicker: Record<string, CompanyProfile>,
  supplement?: CompanySeekingAlphaSupplement | null,
): FactorGradesAssessment {
  const bench = getEffectiveSectorBenchmark(company, companiesByTicker);
  const f = company.fundamentals;

  // 1. Evaluare (25%)
  const valMetrics: FactorMetricRow[] = [
    (() => {
      const s = scoreLowerIsBetter(f.pe, bench.pe);
      return {
        id: 'pe',
        label: 'P/E (Preț / Profit)',
        weightPercent: 30,
        companyValueText: f.pe !== null ? `${formatNumber(f.pe, 1)}x` : UNAVAILABLE_LABEL,
        sectorAverageText: `${formatNumber(bench.pe, 1)}x`,
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Multipli P/E mai mici decât sectorul indică evaluare mai conservatoare.',
      };
    })(),
    (() => {
      const s = scoreLowerIsBetter(f.pb, bench.pb);
      return {
        id: 'pb',
        label: 'P/B (Preț / Valoare contabilă)',
        weightPercent: 15,
        companyValueText: f.pb !== null ? `${formatNumber(f.pb, 2)}x` : UNAVAILABLE_LABEL,
        sectorAverageText: `${formatNumber(bench.pb, 1)}x`,
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Util în special la bănci, REIT-uri și companii intensive în active.',
      };
    })(),
    (() => {
      const s = scoreLowerIsBetter(f.ps, bench.ps);
      return {
        id: 'ps',
        label: 'P/S (Preț / Vânzări)',
        weightPercent: 15,
        companyValueText: f.ps !== null ? `${formatNumber(f.ps, 2)}x` : UNAVAILABLE_LABEL,
        sectorAverageText: `${formatNumber(bench.ps, 1)}x`,
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Arată cât plătește piața pentru 1 unitate de venit.',
      };
    })(),
    (() => {
      const s = scoreLowerIsBetter(f.peg, bench.peg);
      return {
        id: 'peg',
        label: 'PEG (P/E ajustat la creștere)',
        weightPercent: 20,
        companyValueText: f.peg !== null ? `${formatNumber(f.peg, 2)}` : UNAVAILABLE_LABEL,
        sectorAverageText: `${formatNumber(bench.peg, 1)}`,
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Corelează multiplul P/E cu ritmul anual de creștere al profitului.',
      };
    })(),
    (() => {
      const s = scoreLowerIsBetter(f.evToEbitda, bench.evToEbitda);
      return {
        id: 'evToEbitda',
        label: 'EV / EBITDA',
        weightPercent: 20,
        companyValueText: f.evToEbitda !== null ? `${formatNumber(f.evToEbitda, 1)}x` : UNAVAILABLE_LABEL,
        sectorAverageText: `${formatNumber(bench.evToEbitda, 1)}x`,
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Include datoria netă și numerarul în evaluarea operațională.',
      };
    })(),
  ];
  const valuationScore = weightedAverageScore(valMetrics);

  // 2. Creștere (20%)
  const revYoY = computeLatestRevenueGrowthPercent(company);
  const rev3Y = supplement?.revenueGrowth3YCagrPercent ?? null;
  const epsYoY = supplement?.epsGrowthYoYPercent ?? null;
  const growthMetrics: FactorMetricRow[] = [
    (() => {
      const s = scoreHigherIsBetter(revYoY, bench.revenueGrowth, 24);
      return {
        id: 'revYoY',
        label: 'Creștere venituri (ultimul an)',
        weightPercent: 35,
        companyValueText: revYoY !== null ? formatPercent(revYoY, 1, true) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.revenueGrowth, 1, true),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Calculată din ultimele două exerciții financiare anuale raportate.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(rev3Y, bench.revenueGrowth, 24);
      return {
        id: 'rev3Y',
        label: 'CAGR venituri (3 ani)',
        weightPercent: 30,
        companyValueText: rev3Y !== null ? formatPercent(rev3Y, 1, true) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.revenueGrowth, 1, true),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Ritmul compus anual pe 3 ani netezește fluctuațiile pe termen scurt.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(epsYoY, bench.epsGrowth, 22);
      return {
        id: 'epsYoY',
        label: 'Creștere profit / acțiune (EPS YoY)',
        weightPercent: 35,
        companyValueText: epsYoY !== null ? formatPercent(epsYoY, 1, true) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.epsGrowth, 1, true),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Reflectă efectul de levier operațional și impactul răscumpărărilor.',
      };
    })(),
  ];
  const growthScore = weightedAverageScore(growthMetrics);

  // 3. Profitabilitate (25%)
  const grossM = supplement?.grossMarginPercent ?? null;
  const opM = supplement?.operatingMarginPercent ?? null;
  const profMetrics: FactorMetricRow[] = [
    (() => {
      const s = scoreHigherIsBetter(grossM, bench.grossMargin, 28);
      return {
        id: 'grossMargin',
        label: 'Marjă brută',
        weightPercent: 20,
        companyValueText: grossM !== null ? formatPercent(grossM, 1) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.grossMargin, 1),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Reflectă puterea de stabilire a prețurilor față de costurile directe.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(opM, bench.operatingMargin, 26);
      return {
        id: 'opMargin',
        label: 'Marjă operațională (EBIT)',
        weightPercent: 20,
        companyValueText: opM !== null ? formatPercent(opM, 1) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.operatingMargin, 1),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Eficiența activității de bază înainte de dobânzi și taxe.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(f.netMargin, bench.netMargin, 26);
      return {
        id: 'netMargin',
        label: 'Marjă netă',
        weightPercent: 20,
        companyValueText: f.netMargin !== null ? formatPercent(f.netMargin, 1) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.netMargin, 1),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Procentul din vânzări transformat în profit net final.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(f.roe, bench.roe, 22);
      return {
        id: 'roe',
        label: 'ROE (Rentabilitatea capitalului)',
        weightPercent: 20,
        companyValueText: f.roe !== null ? formatPercent(f.roe, 1) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.roe, 1),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Profitabilitatea generată pe capitalul propriu al acționarilor.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(f.roic, bench.roic, 24);
      return {
        id: 'roic',
        label: 'ROIC (Rentabilitatea capitalului investit)',
        weightPercent: 20,
        companyValueText: f.roic !== null ? formatPercent(f.roic, 1) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.roic, 1),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Măsoară avantajul competitiv pe întregul capital (propriu + datorii).',
      };
    })(),
  ];
  const profitabilityScore = weightedAverageScore(profMetrics);

  // 4. Momentum (15%)
  const ret12M = computeSeriesReturnPercent(company.priceHistory['1A']);
  const ret6M = computeSeriesReturnPercent(company.priceHistory['6L']);
  const range52Pos =
    company.week52High !== null &&
    company.week52Low !== null &&
    company.week52High > company.week52Low
      ? ((company.currentPrice - company.week52Low) / (company.week52High - company.week52Low)) *
        100
      : null;

  const momMetrics: FactorMetricRow[] = [
    (() => {
      const s = scoreHigherIsBetter(ret12M, bench.return12M, 24);
      return {
        id: 'ret12M',
        label: 'Randament preț (12 luni)',
        weightPercent: 45,
        companyValueText: ret12M !== null ? formatPercent(ret12M, 1, true) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.return12M, 1, true),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Performanța prețului în ultimele 12 luni din seria istorică.',
      };
    })(),
    (() => {
      const s = scoreHigherIsBetter(ret6M, bench.return6M, 24);
      return {
        id: 'ret6M',
        label: 'Randament preț (6 luni)',
        weightPercent: 35,
        companyValueText: ret6M !== null ? formatPercent(ret6M, 1, true) : UNAVAILABLE_LABEL,
        sectorAverageText: formatPercent(bench.return6M, 1, true),
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Tendința pe termen mediu a cotației față de media sectorului.',
      };
    })(),
    (() => {
      const s = range52Pos !== null ? clampScore(35 + range52Pos * 0.6) : null;
      return {
        id: 'range52',
        label: 'Poziție în intervalul 52 săptămâni',
        weightPercent: 20,
        companyValueText: range52Pos !== null ? `${formatNumber(range52Pos, 0)}% din interval` : UNAVAILABLE_LABEL,
        sectorAverageText: '65% din interval',
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: '0% = minimul pe 52 săptămâni, 100% = maximul pe 52 săptămâni.',
      };
    })(),
  ];
  const momentumScore = weightedAverageScore(momMetrics);

  // 5. Revizuiri ale estimărilor (15%)
  const rev = supplement?.revisions;
  const epsTotalRev =
    rev && rev.epsUp90d !== null && rev.epsDown90d !== null ? rev.epsUp90d + rev.epsDown90d : 0;
  const revTotalRev =
    rev && rev.revUp90d !== null && rev.revDown90d !== null ? rev.revUp90d + rev.revDown90d : 0;
  const epsUpRatio = epsTotalRev > 0 && rev?.epsUp90d !== null ? (rev!.epsUp90d! / epsTotalRev) * 100 : null;
  const revUpRatio = revTotalRev > 0 && rev?.revUp90d !== null ? (rev!.revUp90d! / revTotalRev) * 100 : null;
  const avgEpsSurprise = averageOrNull(
    (supplement?.earningsSurprises ?? []).map((s) => s.epsSurprisePercent),
  );

  const revMetrics: FactorMetricRow[] = [
    (() => {
      const s = epsUpRatio !== null ? clampScore(20 + epsUpRatio * 0.78) : null;
      return {
        id: 'epsRev90d',
        label: 'Revizuiri EPS în creștere (90 zile)',
        weightPercent: 45,
        companyValueText:
          epsUpRatio !== null && rev
            ? `${rev.epsUp90d} în sus / ${rev.epsDown90d} în jos (${formatNumber(epsUpRatio, 0)}%)`
            : UNAVAILABLE_LABEL,
        sectorAverageText: '55% revizuiri pozitive',
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Proporția analiștilor care și-au ridicat estimarea de profit în ultimele 3 luni.',
      };
    })(),
    (() => {
      const s = revUpRatio !== null ? clampScore(20 + revUpRatio * 0.78) : null;
      return {
        id: 'revRev90d',
        label: 'Revizuiri venituri în creștere (90 zile)',
        weightPercent: 30,
        companyValueText:
          revUpRatio !== null && rev
            ? `${rev.revUp90d} în sus / ${rev.revDown90d} în jos (${formatNumber(revUpRatio, 0)}%)`
            : UNAVAILABLE_LABEL,
        sectorAverageText: '55% revizuiri pozitive',
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Indică dacă estimările de vânzări sunt revizuite ascendent sau descendent.',
      };
    })(),
    (() => {
      const s =
        avgEpsSurprise !== null ? clampScore(58 + avgEpsSurprise * 4.2) : null;
      return {
        id: 'surpriseAvg',
        label: 'Surpriză medie EPS la ultimele raportări',
        weightPercent: 25,
        companyValueText:
          avgEpsSurprise !== null ? formatPercent(avgEpsSurprise, 2, true) : UNAVAILABLE_LABEL,
        sectorAverageText: '+2,50%',
        score: s,
        grade: scoreToLetterGrade(s),
        noteRo: 'Diferența procentuală medie între profitul realizat și consensul pieței.',
      };
    })(),
  ];
  const revisionsScore = weightedAverageScore(revMetrics);

  const factors: FactorGradeDetail[] = [
    {
      id: 'valuation',
      label: 'Evaluare',
      explanationId: 'factorValuation',
      weightPercent: 25,
      score: valuationScore,
      grade: scoreToLetterGrade(valuationScore),
      summaryRo:
        valuationScore === null
          ? 'Multiplii de evaluare nu sunt suficienți pentru calcul.'
          : valuationScore >= 70
            ? `Multiplii ${company.ticker} sunt mai atractivi decât media sectorului ${company.sector}.`
            : valuationScore >= 50
              ? `Evaluare apropiată de media sectorului ${company.sector}.`
              : `Acțiunea se tranzacționează la multiplii mai ridicați decât media sectorului ${company.sector}.`,
      metrics: valMetrics,
    },
    {
      id: 'growth',
      label: 'Creștere',
      explanationId: 'factorGrowth',
      weightPercent: 20,
      score: growthScore,
      grade: scoreToLetterGrade(growthScore),
      summaryRo:
        growthScore === null
          ? 'Creșterea organică a veniturilor/EPS este indisponibilă pentru acest tip de instrument (ETF).'
          : growthScore >= 70
            ? 'Ritm de creștere a vânzărilor și profitului peste media sectorială.'
            : growthScore >= 48
              ? 'Creștere stabilă, aliniată cu maturitatea sectorului.'
              : 'Creștere sub media sectorului sau contracție recentă a veniturilor.',
      metrics: growthMetrics,
    },
    {
      id: 'profitability',
      label: 'Profitabilitate',
      explanationId: 'factorProfitability',
      weightPercent: 25,
      score: profitabilityScore,
      grade: scoreToLetterGrade(profitabilityScore),
      summaryRo:
        profitabilityScore === null
          ? 'Indicatorii de profitabilitate pe emitent nu se aplică unui coș ETF diversificat.'
          : profitabilityScore >= 72
            ? 'Marje și rentabilitate a capitalului (ROE/ROIC) superioare concurenței.'
            : profitabilityScore >= 50
              ? 'Profitabilitate solidă, comparabilă cu media sectorului.'
              : 'Marje comprimate față de media sectorului.',
      metrics: profMetrics,
    },
    {
      id: 'momentum',
      label: 'Momentum',
      explanationId: 'factorMomentum',
      weightPercent: 15,
      score: momentumScore,
      grade: scoreToLetterGrade(momentumScore),
      summaryRo:
        momentumScore === null
          ? 'Seria de preț este insuficientă pentru calculul momentumului.'
          : momentumScore >= 70
            ? 'Tendință puternică a prețului în ultimele 6–12 luni.'
            : momentumScore >= 48
              ? 'Evoluție neutră a prețului față de media sectorului.'
              : 'Subperformanță relativă pe preț în ultimele luni.',
      metrics: momMetrics,
    },
    {
      id: 'revisions',
      label: 'Revizuiri ale estimărilor',
      explanationId: 'factorRevisions',
      weightPercent: 15,
      score: revisionsScore,
      grade: scoreToLetterGrade(revisionsScore),
      summaryRo:
        revisionsScore === null
          ? 'Nu există estimări consens EPS ale analiștilor pentru acest instrument.'
          : revisionsScore >= 70
            ? 'Majoritatea analiștilor și-au revizuit estimările în sus în ultimele 90 de zile.'
            : revisionsScore >= 48
              ? 'Estimări echilibrate între revizuiri pozitive și negative.'
              : 'Domină revizuirile descendente asupra profitului și veniturilor viitoare.',
      metrics: revMetrics,
    },
  ];

  const overallScore = weightedAverageScore(
    factors.map((fac) => ({ weightPercent: fac.weightPercent, score: fac.score })),
  );

  return {
    ticker: company.ticker,
    sector: company.sector,
    overallScore,
    overallGrade: scoreToLetterGrade(overallScore),
    methodologyNote:
      'Calcul determinist transparent: fiecare indicator este normalizat față de media sectorului (media = B-/C+ ~64/100), ponderat după schema vizibilă (Evaluare 25%, Profitabilitate 25%, Creștere 20%, Momentum 15%, Revizuiri 15%). Câmpurile lipsă sunt excluse fără penalizare artificială.',
    source: supplement?.source ?? company.source,
    lastUpdated: supplement?.lastUpdated ?? company.lastUpdated,
    factors,
  };
}

/**
 * Calculează cele 4 note pentru dividend (Siguranță, Creștere, Randament, Consecvență)
 * față de media emitenților plătitori de dividende și media sectorului.
 */
export function computeDividendGrades(
  company: CompanyProfile,
  companiesByTicker: Record<string, CompanyProfile>,
): DividendGradesAssessment {
  const { dividend } = company;
  if (!dividend.paysDividend) {
    return {
      available: false,
      overallScore: null,
      overallGrade: 'indisponibil',
      source: company.source,
      lastUpdated: company.lastUpdated,
      items: [],
    };
  }

  const bench = getEffectiveSectorBenchmark(company, companiesByTicker);
  const safety = calculateDividendSafety(company);
  const safetyScore = safety.totalScore;

  // Creștere dividend: combină CAGR 5A + headroom din payout
  const cagr5Y = dividend.cagr5Y;
  const payout = dividend.payoutRatio;
  let growthScore: number | null = null;
  if (cagr5Y !== null) {
    const baseG = scoreHigherIsBetter(cagr5Y, bench.divGrowth5Y, 26) ?? 60;
    const headroomBonus = payout !== null && payout <= 45 ? 10 : payout !== null && payout > 80 ? -12 : 0;
    growthScore = clampScore(baseG + headroomBonus);
  }

  // Randament curent vs sector (cu protecție împotriva capcanei randamentului excesiv dacă safety < 55)
  const yPct = dividend.yieldPercent;
  let yieldScore = scoreHigherIsBetter(yPct, bench.divYield, 26);
  if (yieldScore !== null && safetyScore !== null && safetyScore < 55 && (yPct ?? 0) > 6) {
    yieldScore = Math.min(yieldScore, 48); // Penalizează „yield trap” în nota randamentului
  }

  // Consecvență: ani consecutivi de creștere neîntreruptă
  const streak = dividend.consecutiveGrowthYears;
  let consistencyScore: number | null = null;
  if (streak !== null) {
    if (streak >= 50) consistencyScore = 98;
    else if (streak >= 25) consistencyScore = 90;
    else if (streak >= 15) consistencyScore = 81;
    else if (streak >= 10) consistencyScore = 72;
    else if (streak >= 5) consistencyScore = 58;
    else if (streak >= 2) consistencyScore = 44;
    else consistencyScore = 26;
  }

  const items: DividendGradeItem[] = [
    {
      id: 'safety',
      label: 'Siguranță dividend',
      explanationId: 'dividendSafetyScore',
      score: safetyScore,
      grade: scoreToLetterGrade(safetyScore),
      metricSummary: safetyScore !== null ? `${safetyScore}/100 (${safety.verdict})` : UNAVAILABLE_LABEL,
      sectorComparisonText: 'Prag confortabil ≥ 75/100',
      noteRo: 'Reflectă acoperirea din FCF, profit net, îndatorare și marja de profit.',
    },
    {
      id: 'growth',
      label: 'Creștere dividend',
      explanationId: 'dividendCagr5Y',
      score: growthScore,
      grade: scoreToLetterGrade(growthScore),
      metricSummary: cagr5Y !== null ? `CAGR 5A: ${formatPercent(cagr5Y, 1)}` : UNAVAILABLE_LABEL,
      sectorComparisonText: `Medie sector: ${formatPercent(bench.divGrowth5Y, 1)}`,
      noteRo: 'Ritmul anualizat al creșterii dividendului pe 5 ani și marja de payout.',
    },
    {
      id: 'yield',
      label: 'Randament dividend',
      explanationId: 'dividendYield',
      score: yieldScore,
      grade: scoreToLetterGrade(yieldScore),
      metricSummary: yPct !== null ? formatPercent(yPct, 2) : UNAVAILABLE_LABEL,
      sectorComparisonText: `Medie sector: ${formatPercent(bench.divYield, 2)}`,
      noteRo: 'Venitul anual raportat la prețul curent (ajustat dacă riscul de tăiere e ridicat).',
    },
    {
      id: 'consistency',
      label: 'Consecvență plăți',
      explanationId: 'dividendGrades',
      score: consistencyScore,
      grade: scoreToLetterGrade(consistencyScore),
      metricSummary: streak !== null ? `${streak} ani consecutivi` : UNAVAILABLE_LABEL,
      sectorComparisonText: `Reper sector: ${bench.divStreakYears} ani`,
      noteRo: 'Durata seriei neîntrerupte de creșteri anuale ale dividendului.',
    },
  ];

  const overallScore = weightedAverageScore([
    { weightPercent: 40, score: safetyScore },
    { weightPercent: 25, score: growthScore },
    { weightPercent: 20, score: yieldScore },
    { weightPercent: 15, score: consistencyScore },
  ]);

  return {
    available: true,
    overallScore,
    overallGrade: scoreToLetterGrade(overallScore),
    source: company.source,
    lastUpdated: company.lastUpdated,
    items,
  };
}

/**
 * Construiește tabelul comparativ al companiei curente cu companiile similare (Peers).
 */
export function buildPeersComparison(
  company: CompanyProfile,
  companiesByTicker: Record<string, CompanyProfile>,
  supplementsByTicker: Record<string, CompanySeekingAlphaSupplement>,
): PeerComparisonRow[] {
  const sup = supplementsByTicker[company.ticker];
  const explicitPeers = (sup?.peerTickers ?? [])
    .map((t) => companiesByTicker[t])
    .filter((c): c is CompanyProfile => Boolean(c) && c.ticker !== company.ticker);

  const fallbackPeers = Object.values(companiesByTicker)
    .filter(
      (c) =>
        c.ticker !== company.ticker &&
        !explicitPeers.some((p) => p.ticker === c.ticker) &&
        (c.sector === company.sector || c.country === company.country),
    )
    .slice(0, Math.max(0, 3 - explicitPeers.length));

  const list = [company, ...explicitPeers, ...fallbackPeers].slice(0, 5);

  return list.map((item) => {
    const itemSup = supplementsByTicker[item.ticker] ?? null;
    const grades = computeFactorGrades(item, companiesByTicker, itemSup);
    return {
      ticker: item.ticker,
      name: item.name,
      isCurrent: item.ticker === company.ticker,
      assetType: item.assetType ?? 'Acțiune',
      sector: item.sector,
      currency: item.currency,
      currentPrice: item.currentPrice,
      marketCapBillions: item.marketCapBillions,
      factorGrade: grades.overallGrade,
      pe: item.fundamentals.pe,
      pb: item.fundamentals.pb,
      roe: item.fundamentals.roe,
      roic: item.fundamentals.roic,
      netMargin: item.fundamentals.netMargin,
      debtToEquity: item.fundamentals.debtToEquity,
      dividendYield: item.dividend.paysDividend ? item.dividend.yieldPercent : null,
      revenueGrowthPercent: computeLatestRevenueGrowthPercent(item),
    };
  });
}

export function getDefaultDcfInputs(company: CompanyProfile): DcfValuationInputs {
  const revG = computeLatestRevenueGrowthPercent(company);
  const stage1 = revG !== null ? Math.max(2, Math.min(18, Number((revG * 0.75).toFixed(1)))) : 8;
  const wacc = company.currency === 'RON' ? 11.0 : 9.0;
  const terminal = company.currency === 'RON' ? 3.5 : 2.5;
  return {
    waccPercent: wacc,
    stage1GrowthPercent: stage1,
    terminalGrowthPercent: terminal,
    projectionYears: 5,
    marginOfSafetyPercent: 20,
  };
}

/**
 * Calculator DCF în 2 etape cu ipoteze complet editabile.
 * Returnează explicit available: false (pentru „indisponibil”) la ETF-uri, bănci fără FCF sau FCF <= 0.
 */
export function calculateDcfValuation(
  company: CompanyProfile,
  supplement: CompanySeekingAlphaSupplement | null | undefined,
  inputs: DcfValuationInputs,
): DcfValuationResult {
  if (company.assetType === 'ETF') {
    return {
      available: false,
      reasonIfUnavailable: 'Modelul DCF nu se aplică ETF-urilor de indici (active diversificate fără FCF propriu).',
      baseFcfBillions: null,
      sharesOutstandingMillions: null,
      pvExplicitFcfBillions: null,
      pvTerminalValueBillions: null,
      totalIntrinsicEquityBillions: null,
      intrinsicValuePerShare: null,
      targetBuyPriceWithMos: null,
      upsidePercent: null,
      projectedYears: [],
    };
  }

  const sortedFin = [...company.financials]
    .filter((f) => f.freeCashFlow !== null)
    .sort((a, b) => b.year - a.year);
  const baseFcfBillions =
    company.fundamentals.freeCashFlow ??
    (sortedFin.length > 0 && sortedFin[0].freeCashFlow !== null
      ? sortedFin[0].freeCashFlow / 1000
      : null);
  const shares = supplement?.sharesOutstandingMillions ?? null;

  if (baseFcfBillions === null || baseFcfBillions <= 0 || shares === null || shares <= 0) {
    return {
      available: false,
      reasonIfUnavailable:
        'Fluxul de numerar liber (FCF) sau numărul de acțiuni este indisponibil/negativ (ex. instituții bancare) — DCF nu poate fi calculat fiabil.',
      baseFcfBillions,
      sharesOutstandingMillions: shares,
      pvExplicitFcfBillions: null,
      pvTerminalValueBillions: null,
      totalIntrinsicEquityBillions: null,
      intrinsicValuePerShare: null,
      targetBuyPriceWithMos: null,
      upsidePercent: null,
      projectedYears: [],
    };
  }

  const wacc = Math.max(0.03, inputs.waccPercent / 100);
  const g1 = Math.max(-0.2, Math.min(0.4, inputs.stage1GrowthPercent / 100));
  const gTerm = Math.max(0, Math.min(wacc - 0.005, inputs.terminalGrowthPercent / 100));
  const years = Math.max(3, Math.min(10, Math.round(inputs.projectionYears)));
  const mos = Math.max(0, Math.min(60, inputs.marginOfSafetyPercent)) / 100;

  let currentFcf = baseFcfBillions;
  let pvExplicit = 0;
  const projectedYears: DcfValuationResult['projectedYears'] = [];

  for (let t = 1; t <= years; t++) {
    currentFcf = currentFcf * (1 + g1);
    const discounted = currentFcf / Math.pow(1 + wacc, t);
    pvExplicit += discounted;
    projectedYears.push({
      yearOffset: t,
      fcfBillions: Number(currentFcf.toFixed(2)),
      discountedFcfBillions: Number(discounted.toFixed(2)),
    });
  }

  const terminalValue = (currentFcf * (1 + gTerm)) / (wacc - gTerm);
  const pvTerminal = terminalValue / Math.pow(1 + wacc, years);
  const totalIntrinsicBillions = pvExplicit + pvTerminal;

  // FCF e în miliarde (10^9), acțiunile sunt în milioane (10^6) => multiplicator 1000
  const intrinsicPerShare = (totalIntrinsicBillions * 1000) / shares;
  const targetBuy = intrinsicPerShare * (1 - mos);
  const upsidePercent =
    company.currentPrice > 0
      ? ((intrinsicPerShare - company.currentPrice) / company.currentPrice) * 100
      : null;

  return {
    available: true,
    baseFcfBillions: Number(baseFcfBillions.toFixed(2)),
    sharesOutstandingMillions: shares,
    pvExplicitFcfBillions: Number(pvExplicit.toFixed(2)),
    pvTerminalValueBillions: Number(pvTerminal.toFixed(2)),
    totalIntrinsicEquityBillions: Number(totalIntrinsicBillions.toFixed(2)),
    intrinsicValuePerShare: Number(intrinsicPerShare.toFixed(2)),
    targetBuyPriceWithMos: Number(targetBuy.toFixed(2)),
    upsidePercent: upsidePercent !== null ? Number(upsidePercent.toFixed(1)) : null,
    projectedYears,
  };
}

export function getDefaultDdmInputs(company: CompanyProfile): DdmValuationInputs {
  const cagr = company.dividend.cagr5Y ?? 5.0;
  const stage1 = Math.max(2, Math.min(15, Number(cagr.toFixed(1))));
  const reqReturn = company.currency === 'RON' ? 10.5 : 8.5;
  const perpetual = company.currency === 'RON' ? 4.0 : 3.0;
  return {
    requiredReturnPercent: reqReturn,
    stage1GrowthPercent: stage1,
    stage1Years: 5,
    perpetualGrowthPercent: perpetual,
    marginOfSafetyPercent: 15,
  };
}

/**
 * Calculator DDM (Gordon Growth + Model în 2 etape) pentru companii plătitoare de dividende.
 */
export function calculateDdmValuation(
  company: CompanyProfile,
  inputs: DdmValuationInputs,
): DdmValuationResult {
  const dps0 = company.dividend.annualDividendPerShare;
  if (!company.dividend.paysDividend || dps0 === null || dps0 <= 0) {
    return {
      available: false,
      reasonIfUnavailable:
        'Modelul de actualizare a dividendelor (DDM) se aplică doar instrumentelor care distribuie dividende în numerar.',
      currentAnnualDps: null,
      gordonValuePerShare: null,
      twoStageValuePerShare: null,
      targetBuyPriceWithMos: null,
      upsidePercent: null,
    };
  }

  const r = Math.max(0.03, inputs.requiredReturnPercent / 100);
  const gPerp = inputs.perpetualGrowthPercent / 100;
  if (r <= gPerp + 0.005) {
    return {
      available: false,
      reasonIfUnavailable:
        'Randamentul cerut (r) trebuie să fie strict mai mare decât rata perpetuă de creștere (g) cu cel puțin 0,5%.',
      currentAnnualDps: dps0,
      gordonValuePerShare: null,
      twoStageValuePerShare: null,
      targetBuyPriceWithMos: null,
      upsidePercent: null,
    };
  }

  const g1 = Math.max(-0.1, Math.min(0.3, inputs.stage1GrowthPercent / 100));
  const years = Math.max(1, Math.min(10, Math.round(inputs.stage1Years)));
  const mos = Math.max(0, Math.min(60, inputs.marginOfSafetyPercent)) / 100;

  // 1. Model Gordon Growth clasic: D1 / (r - g)
  const gordonValue = (dps0 * (1 + gPerp)) / (r - gPerp);

  // 2. Model DDM în 2 etape
  let dps = dps0;
  let pvStage1 = 0;
  for (let t = 1; t <= years; t++) {
    dps = dps * (1 + g1);
    pvStage1 += dps / Math.pow(1 + r, t);
  }
  const terminalVal = (dps * (1 + gPerp)) / (r - gPerp);
  const pvTerminal = terminalVal / Math.pow(1 + r, years);
  const twoStageValue = pvStage1 + pvTerminal;

  const targetBuy = twoStageValue * (1 - mos);
  const upside =
    company.currentPrice > 0
      ? ((twoStageValue - company.currentPrice) / company.currentPrice) * 100
      : null;

  return {
    available: true,
    currentAnnualDps: dps0,
    gordonValuePerShare: Number(gordonValue.toFixed(2)),
    twoStageValuePerShare: Number(twoStageValue.toFixed(2)),
    targetBuyPriceWithMos: Number(targetBuy.toFixed(2)),
    upsidePercent: upside !== null ? Number(upside.toFixed(1)) : null,
  };
}
