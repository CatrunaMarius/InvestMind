/**
 * Calcule pure pentru analiza dividendelor:
 * 1. Scor de siguranță a dividendului (0-100) cu explicație transparentă per factor.
 * 2. Impozit pe dividende configurabil pe țară (reținere la sursă + impozit în România) și calcul Brut -> Net.
 * 3. Detectarea riscului de tăiere a dividendului (payout profit, payout FCF, datorie, tendința veniturilor).
 * 4. Clasificare: Dividend Kings / Aristocrats, Creștere vs. Randament mare, Capcana randamentului ridicat.
 * 5. Calculator obiectiv de venit pasiv ("vreau X lei/lună din dividende").
 * 6. Calendar lunar de dividende (brut & net) și Simulator DRIP (5 / 10 / 20 / 30 ani).
 */
import type {
  CalendarDividendEvent,
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  CurrencyCode,
  DividendChangeEvent,
  DividendClassification,
  DividendCutRiskAssessment,
  DividendCutRiskSignal,
  DividendPatternDateMarker,
  DividendSafetyAssessment,
  DividendSafetyFactor,
  DividendTaxConfig,
  DividendTaxRule,
  DividendYieldHeatmapItem,
  DividendYieldHeatmapSummary,
  DividendYieldHeatmapTier,
  DripYearRow,
  Next12MonthDividendItem,
  Next12MonthDividendPoint,
  Next12MonthsDividendProjection,
  PassiveIncomeGoalInput,
  PassiveIncomeGoalResult,
  PortfolioDripHoldingResult,
  PortfolioDripSimulationResult,
  PortfolioPosition,
  RealizedForecastMonthPoint,
  RealizedForecastYearPoint,
  Transaction,
  UnifiedCalendarEvent,
} from '../types/finance';
import { convertCurrencyAtDate, SPOT_FX_TO_USD } from './fxRates';
import { convertCurrency } from './portfolioCalc';
import { formatNumber, formatPercent, UNAVAILABLE_LABEL } from './formatters';

export const MONTH_NAMES_RO = [
  'Ianuarie',
  'Februarie',
  'Martie',
  'Aprilie',
  'Mai',
  'Iunie',
  'Iulie',
  'August',
  'Septembrie',
  'Octombrie',
  'Noiembrie',
  'Decembrie',
];

export const DEFAULT_DIVIDEND_TAX_CONFIG: DividendTaxConfig = {
  SUA: {
    country: 'SUA',
    withholdingTaxPercent: 10,
    romaniaTaxPercent: 0,
  },
  România: {
    country: 'România',
    withholdingTaxPercent: 10,
    romaniaTaxPercent: 0,
  },
  Olanda: {
    country: 'Olanda',
    withholdingTaxPercent: 15,
    romaniaTaxPercent: 0,
  },
  Germania: {
    country: 'Germania',
    withholdingTaxPercent: 26.38,
    romaniaTaxPercent: 0,
  },
  'Marea Britanie': {
    country: 'Marea Britanie',
    withholdingTaxPercent: 0,
    romaniaTaxPercent: 10,
  },
};

export function getTaxRuleForCountry(
  country: string,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
): DividendTaxRule {
  const existing = taxConfig[country] ?? DEFAULT_DIVIDEND_TAX_CONFIG[country];
  if (existing) {
    return existing;
  }
  return {
    country,
    withholdingTaxPercent: 15,
    romaniaTaxPercent: 0,
  };
}

export function getEffectiveTaxPercentForCountry(
  country: string,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
): number {
  const rule = getTaxRuleForCountry(country, taxConfig);
  const sum = Math.max(0, rule.withholdingTaxPercent) + Math.max(0, rule.romaniaTaxPercent);
  return Math.min(100, Number(sum.toFixed(2)));
}

export function calculateNetDividend(
  grossAmount: number,
  country: string,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
): {
  grossAmount: number;
  netAmount: number;
  taxAmount: number;
  taxPercent: number;
} {
  const safeGross = Math.max(0, grossAmount);
  const taxPercent = getEffectiveTaxPercentForCountry(country, taxConfig);
  const taxAmount = Number(((safeGross * taxPercent) / 100).toFixed(2));
  const netAmount = Number(Math.max(0, safeGross - taxAmount).toFixed(2));
  return {
    grossAmount: Number(safeGross.toFixed(2)),
    netAmount,
    taxAmount,
    taxPercent,
  };
}

export interface PortfolioDividendTaxBreakdownRow {
  ticker: string;
  companyName: string;
  country: string;
  grossAnnualDisplay: number;
  taxPercent: number;
  taxAmountDisplay: number;
  netAnnualDisplay: number;
}

export interface PortfolioDividendNetSummary {
  totalGrossAnnual: number;
  totalTaxAnnual: number;
  totalNetAnnual: number;
  effectiveTaxPercent: number;
  rows: PortfolioDividendTaxBreakdownRow[];
}

export function calculatePortfolioDividendNetSummary(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
): PortfolioDividendNetSummary {
  const rows: PortfolioDividendTaxBreakdownRow[] = [];
  let totalGrossAnnual = 0;
  let totalTaxAnnual = 0;
  let totalNetAnnual = 0;

  for (const pos of positions) {
    const comp = companiesByTicker[pos.ticker];
    const country = comp?.country ?? pos.country;
    const gross = pos.estimatedAnnualDividendDisplay;
    if (gross <= 0) continue;

    const calc = calculateNetDividend(gross, country, taxConfig);
    totalGrossAnnual += calc.grossAmount;
    totalTaxAnnual += calc.taxAmount;
    totalNetAnnual += calc.netAmount;

    rows.push({
      ticker: pos.ticker,
      companyName: pos.companyName,
      country,
      grossAnnualDisplay: calc.grossAmount,
      taxPercent: calc.taxPercent,
      taxAmountDisplay: calc.taxAmount,
      netAnnualDisplay: calc.netAmount,
    });
  }

  const effectiveTaxPercent =
    totalGrossAnnual > 0 ? Number(((totalTaxAnnual / totalGrossAnnual) * 100).toFixed(2)) : 0;

  return {
    totalGrossAnnual: Number(totalGrossAnnual.toFixed(2)),
    totalTaxAnnual: Number(totalTaxAnnual.toFixed(2)),
    totalNetAnnual: Number(totalNetAnnual.toFixed(2)),
    effectiveTaxPercent,
    rows: rows.sort((a, b) => b.netAnnualDisplay - a.netAnnualDisplay),
  };
}

/**
 * Calculează scorul de siguranță a dividendului (0-100) pe baza a 5 factori fundamentali.
 * Nu inventează cifre: dacă un factor lipsește, îl marchează „indisponibil” și normalizează scorul.
 */
export function calculateDividendSafety(company: CompanyProfile): DividendSafetyAssessment {
  const { dividend, fundamentals } = company;

  if (!dividend.paysDividend) {
    return {
      available: false,
      totalScore: null,
      verdict: 'Compania nu distribuie dividende în prezent (reinvestește profitul).',
      factors: [],
    };
  }

  const factors: DividendSafetyFactor[] = [];

  // Factor 1: FCF Payout Ratio (max 30 puncte)
  if (dividend.fcfPayoutRatio !== null) {
    let score = 10;
    let status: DividendSafetyFactor['status'] = 'atentie';
    if (dividend.fcfPayoutRatio <= 60) {
      score = 30;
      status = 'puternic';
    } else if (dividend.fcfPayoutRatio <= 80) {
      score = 21;
      status = 'moderat';
    } else if (dividend.fcfPayoutRatio <= 95) {
      score = 12;
      status = 'atentie';
    } else {
      score = 4;
      status = 'atentie';
    }
    factors.push({
      id: 'fcf-payout',
      label: 'Acoperire din Free Cash Flow (FCF Payout)',
      valueDisplay: `${formatNumber(dividend.fcfPayoutRatio, 1)}%`,
      score,
      maxScore: 30,
      status,
      explanation:
        'Măsoară ce procent din numerarul liber real este folosit pentru plata dividendelor. Sub 60% oferă o marjă excelentă de siguranță.',
    });
  } else {
    factors.push({
      id: 'fcf-payout',
      label: 'Acoperire din Free Cash Flow (FCF Payout)',
      valueDisplay: UNAVAILABLE_LABEL,
      score: 0,
      maxScore: 0,
      status: 'indisponibil',
      explanation:
        'Fluxul de numerar liber nu este raportat standard pentru acest sector (de exemplu bănci); se folosește Payout Ratio din profit.',
    });
  }

  // Factor 2: Earnings Payout Ratio (max 20 puncte)
  if (dividend.payoutRatio !== null) {
    let score = 10;
    let status: DividendSafetyFactor['status'] = 'moderat';
    if (dividend.payoutRatio <= 55) {
      score = 20;
      status = 'puternic';
    } else if (dividend.payoutRatio <= 78) {
      score = 14;
      status = 'moderat';
    } else {
      score = 6;
      status = 'atentie';
    }
    factors.push({
      id: 'earnings-payout',
      label: 'Payout Ratio (din profit net)',
      valueDisplay: `${formatNumber(dividend.payoutRatio, 1)}%`,
      score,
      maxScore: 20,
      status,
      explanation:
        'Indică ponderea profitului distribuită ca dividende. O valoare moderată lasă resurse suficiente pentru investiții și rezerve.',
    });
  }

  // Factor 3: Ani consecutivi de creștere (max 20 puncte)
  if (dividend.consecutiveGrowthYears !== null) {
    const yrs = dividend.consecutiveGrowthYears;
    let score = 6;
    let status: DividendSafetyFactor['status'] = 'atentie';
    if (yrs >= 25) {
      score = 20;
      status = 'puternic';
    } else if (yrs >= 10) {
      score = 16;
      status = 'puternic';
    } else if (yrs >= 4) {
      score = 11;
      status = 'moderat';
    }
    factors.push({
      id: 'growth-streak',
      label: 'Istoric de creștere consecutivă',
      valueDisplay: `${yrs} ani`,
      score,
      maxScore: 20,
      status,
      explanation:
        'Companiile cu peste 10–25 de ani de creșteri neîntrerupte demonstrează disciplină financiară prin cicluri economice dificile.',
    });
  }

  // Factor 4: Nivelul datoriilor (Datorie / Capital) (max 15 puncte)
  if (fundamentals.debtToEquity !== null) {
    let score = 8;
    let status: DividendSafetyFactor['status'] = 'moderat';
    if (fundamentals.debtToEquity <= 0.6) {
      score = 15;
      status = 'puternic';
    } else if (fundamentals.debtToEquity <= 1.3) {
      score = 11;
      status = 'moderat';
    } else {
      score = 5;
      status = 'atentie';
    }
    factors.push({
      id: 'debt-load',
      label: 'Îndatorare (Datorie / Capital)',
      valueDisplay: `${formatNumber(fundamentals.debtToEquity, 2)}x`,
      score,
      maxScore: 15,
      status,
      explanation:
        'Datoriile reduse protejează dividendul atunci când dobânzile cresc sau veniturile încetinesc temporar.',
    });
  } else {
    factors.push({
      id: 'debt-load',
      label: 'Îndatorare (Datorie / Capital)',
      valueDisplay: UNAVAILABLE_LABEL,
      score: 0,
      maxScore: 0,
      status: 'indisponibil',
      explanation:
        'Indicator neaplicabil în forma clasică pentru instituții financiare/bănci reglementate prin adecvarea capitalului.',
    });
  }

  // Factor 5: Profitabilitate / Marjă netă (max 15 puncte)
  if (fundamentals.netMargin !== null) {
    let score = 8;
    let status: DividendSafetyFactor['status'] = 'moderat';
    if (fundamentals.netMargin >= 20) {
      score = 15;
      status = 'puternic';
    } else if (fundamentals.netMargin >= 10) {
      score = 11;
      status = 'moderat';
    } else {
      score = 5;
      status = 'atentie';
    }
    factors.push({
      id: 'net-margin',
      label: 'Marjă netă de profit',
      valueDisplay: `${formatNumber(fundamentals.netMargin, 1)}%`,
      score,
      maxScore: 15,
      status,
      explanation:
        'Marjele nete ridicate oferă o pernă de siguranță în perioadele cu inflație sau presiune pe costuri.',
    });
  }

  const earned = factors.reduce((acc, f) => acc + f.score, 0);
  const possible = factors.reduce((acc, f) => acc + f.maxScore, 0);
  const totalScore = possible > 0 ? Math.round((earned / possible) * 100) : null;

  let verdict = 'Indisponibil';
  if (totalScore !== null) {
    if (totalScore >= 80) verdict = 'Siguranță ridicată';
    else if (totalScore >= 60) verdict = 'Siguranță moderată';
    else verdict = 'Necesită monitorizare atentă';
  }

  return {
    available: true,
    totalScore,
    verdict,
    factors,
  };
}

/**
 * Detectarea riscului de tăiere a dividendului pe 4 piloni expliciți:
 * - Payout Ratio din profit net
 * - Payout Ratio din Free Cash Flow (FCF)
 * - Îndatorare (Datorie / Capital)
 * - Tendința veniturilor pe ultimii ani
 */
export function assessDividendCutRisk(company: CompanyProfile): DividendCutRiskAssessment {
  const { dividend, fundamentals, financials } = company;

  if (!dividend.paysDividend) {
    return {
      available: false,
      riskLevel: 'fara_dividende',
      riskLabel: 'Nu se aplică (fără dividende)',
      summary: 'Compania nu plătește dividende în prezent; profitul este reinvestit integral.',
      signals: [],
    };
  }

  const signals: DividendCutRiskSignal[] = [];

  // 1. Payout din profit net
  if (dividend.payoutRatio !== null) {
    const pr = dividend.payoutRatio;
    const severity: DividendCutRiskSignal['severity'] =
      pr > 80 ? 'ridicat' : pr > 60 ? 'moderat' : 'scazut';
    signals.push({
      id: 'earnings-payout',
      label: 'Payout din profit net',
      valueDisplay: formatPercent(pr, 1),
      severity,
      explanation:
        pr > 80
          ? 'Peste 80% din profit merge către dividende; orice scădere a câștigurilor poate forța o reducere.'
          : pr > 60
            ? 'Payout moderat (60–80%), sustenabil dacă profitabilitatea rămâne stabilă.'
            : 'Acoperire confortabilă din profit net (≤ 60%), cu rezervă pentru investiții.',
    });
  } else {
    signals.push({
      id: 'earnings-payout',
      label: 'Payout din profit net',
      valueDisplay: UNAVAILABLE_LABEL,
      severity: 'indisponibil',
      explanation: 'Datele despre rata de distribuire din profit nu sunt disponibile.',
    });
  }

  // 2. Payout din FCF
  if (dividend.fcfPayoutRatio !== null) {
    const fcfPr = dividend.fcfPayoutRatio;
    const severity: DividendCutRiskSignal['severity'] =
      fcfPr > 85 ? 'ridicat' : fcfPr > 65 ? 'moderat' : 'scazut';
    signals.push({
      id: 'fcf-payout',
      label: 'Payout din Free Cash Flow (FCF)',
      valueDisplay: formatPercent(fcfPr, 1),
      severity,
      explanation:
        fcfPr > 85
          ? 'Dividendul consumă aproape tot fluxul de numerar liber (> 85%); marjă mică de eroare.'
          : fcfPr > 65
            ? 'Consumă 65–85% din FCF; necesită monitorizare dacă investițiile CAPEX cresc.'
            : 'Numerarul liber acoperă lejer dividendul (≤ 65%).',
    });
  } else {
    signals.push({
      id: 'fcf-payout',
      label: 'Payout din Free Cash Flow (FCF)',
      valueDisplay: UNAVAILABLE_LABEL,
      severity: 'indisponibil',
      explanation:
        'FCF nu este aplicabil standard acestui sector (ex. instituții bancare); urmărește payout-ul din profit.',
    });
  }

  // 3. Datorie / Capital
  if (fundamentals.debtToEquity !== null) {
    const de = fundamentals.debtToEquity;
    const severity: DividendCutRiskSignal['severity'] =
      de > 1.6 ? 'ridicat' : de > 0.8 ? 'moderat' : 'scazut';
    signals.push({
      id: 'debt',
      label: 'Datorie / Capital propriu',
      valueDisplay: `${formatNumber(de, 2)}x`,
      severity,
      explanation:
        de > 1.6
          ? 'Îndatorare ridicată (> 1,6x); refinanțarea datoriilor la dobânzi mari poate concura cu dividendul.'
          : de > 0.8
            ? 'Îndatorare moderată (0,8x–1,6x); gestionabilă la marjele actuale.'
            : 'Bilanț conservator cu datorii reduse (≤ 0,8x).',
    });
  } else {
    signals.push({
      id: 'debt',
      label: 'Datorie / Capital propriu',
      valueDisplay: UNAVAILABLE_LABEL,
      severity: 'indisponibil',
      explanation: 'Indicatorul clasic Datorie/Capital nu se aplică instituțiilor financiare.',
    });
  }

  // 4. Tendința veniturilor
  const revRows = financials
    .filter((f): f is { year: number; revenue: number; netIncome: number | null; freeCashFlow: number | null } =>
      f.revenue !== null && f.revenue > 0,
    )
    .sort((a, b) => a.year - b.year);

  if (revRows.length >= 2) {
    const first = revRows[0];
    const latest = revRows[revRows.length - 1];
    const peak = Math.max(...revRows.map((r) => r.revenue));
    const overallChangePct = ((latest.revenue - first.revenue) / first.revenue) * 100;
    const dropFromPeakPct = ((latest.revenue - peak) / peak) * 100;

    let severity: DividendCutRiskSignal['severity'] = 'scazut';
    let trendDesc = `Creștere ${formatPercent(overallChangePct, 1, true)} (${first.year}–${latest.year})`;
    let explanation = 'Veniturile au o tendință ascendentă, susținând sustenabilitatea și creșterea dividendului.';

    if (dropFromPeakPct <= -12 || overallChangePct <= -5) {
      severity = 'ridicat';
      trendDesc = `${formatPercent(overallChangePct, 1, true)} (${first.year}–${latest.year}; ${formatPercent(dropFromPeakPct, 1)} vs vârf)`;
      explanation =
        'Veniturile au scăzut vizibil față de vârful recent; o contracție prelungită a vânzărilor poate pune presiune pe dividend.';
    } else if (overallChangePct < 3) {
      severity = 'moderat';
      trendDesc = `Stagnantă ${formatPercent(overallChangePct, 1, true)} (${first.year}–${latest.year})`;
      explanation = 'Veniturile cresc lent sau stagnează; creșterile viitoare de dividend pot fi modeste.';
    }

    signals.push({
      id: 'revenue-trend',
      label: 'Tendința veniturilor',
      valueDisplay: trendDesc,
      severity,
      explanation,
    });
  } else {
    signals.push({
      id: 'revenue-trend',
      label: 'Tendința veniturilor',
      valueDisplay: UNAVAILABLE_LABEL,
      severity: 'indisponibil',
      explanation: 'Insuficiente situații financiare anuale pentru determinarea tendinței.',
    });
  }

  const highCount = signals.filter((s) => s.severity === 'ridicat').length;
  const modCount = signals.filter((s) => s.severity === 'moderat').length;

  let riskLevel: DividendCutRiskAssessment['riskLevel'] = 'scazut';
  let riskLabel = 'Risc scăzut de tăiere';
  let summary =
    'Indicatorii de acoperire din profit/FCF, îndatorarea și evoluția veniturilor susțin stabilitatea dividendului.';

  if (highCount >= 2 || (highCount === 1 && modCount >= 2)) {
    riskLevel = 'ridicat';
    riskLabel = 'Risc ridicat de tăiere';
    summary =
      'Mai multe semnale de avertizare simultane (payout ridicat, datorie mare sau scădere de venituri). Analizează atent sustenabilitatea înainte de decizie.';
  } else if (highCount === 1 || modCount >= 2) {
    riskLevel = 'moderat';
    riskLabel = 'Risc moderat (necesită monitorizare)';
    summary =
      'Există cel puțin un factor de presiune asupra dividendului (de ex. payout aproape de limită, datorie mai mare sau venituri volatile).';
  }

  return {
    available: true,
    riskLevel,
    riskLabel,
    summary,
    signals,
  };
}

/**
 * Clasifică o companie în categoriile consacrate ale investițiilor în dividende:
 * - Dividend King (>= 50 ani creștere)
 * - Dividend Aristocrat (>= 25 ani creștere)
 * - Creștere a dividendului (Dividend Growth)
 * - Randament mare (High Yield)
 * - Capcană a randamentului ridicat (Yield Trap)
 * - Fără dividende (Reinvestire)
 */
export function classifyDividendProfile(company: CompanyProfile): DividendClassification {
  const { dividend } = company;

  if (!dividend.paysDividend) {
    return {
      id: 'no_dividend',
      label: 'Fără dividende (Reinvestire)',
      secondaryStyle: 'Reinvestire',
      reason: 'Compania reinvestește integral profiturile pentru creștere internă și nu plătește dividende.',
      criteriaMet: ['PaysDividend = Nu'],
    };
  }

  const streak = dividend.consecutiveGrowthYears ?? 0;
  const yieldPct = dividend.yieldPercent ?? 0;
  const cagr5Y = dividend.cagr5Y ?? 0;
  const payout = dividend.payoutRatio ?? 0;
  const fcfPayout = dividend.fcfPayoutRatio ?? 0;
  const risk = assessDividendCutRisk(company);
  const revDecline = risk.signals.some(
    (s) => s.id === 'revenue-trend' && s.severity === 'ridicat',
  );

  // Detectăm capcana randamentului ridicat: randament foarte mare (>= 6%) combinat cu risc ridicat / payout excesiv / scădere de venituri sau dividend istoric în scădere
  const histDivs = dividend.history.map((h) => h.amountPerShare);
  const dividendShrankRecently =
    histDivs.length >= 2 && histDivs[histDivs.length - 1] < histDivs[0] * 0.92;

  const isYieldTrap =
    yieldPct >= 6.0 &&
    (risk.riskLevel === 'ridicat' ||
      payout > 85 ||
      fcfPayout > 90 ||
      (streak < 5 && (revDecline || dividendShrankRecently)));

  if (isYieldTrap) {
    const criteria: string[] = [`Randament ${formatPercent(yieldPct)}`];
    if (revDecline) criteria.push('Venituri în scădere față de vârf');
    if (dividendShrankRecently) criteria.push('Dividend/acțiune mai mic decât în 2023');
    if (payout > 85) criteria.push(`Payout profit ${formatPercent(payout, 1)}`);
    if (fcfPayout > 90) criteria.push(`Payout FCF ${formatPercent(fcfPayout, 1)}`);

    return {
      id: 'yield_trap',
      label: 'Capcană a randamentului ridicat',
      secondaryStyle: 'Randament mare',
      reason:
        'Randamentul pare foarte atractiv (> 6%), dar este însoțit de semnale de fragilitate (venituri/dividende volatile sau acoperire sub presiune).',
      criteriaMet: criteria,
    };
  }

  if (streak >= 50) {
    return {
      id: 'dividend_king',
      label: 'Dividend King',
      secondaryStyle: yieldPct >= 3.0 ? 'Mixt' : 'Creștere',
      reason: `${streak} ani consecutivi de creștere neîntreruptă a dividendului (pragul minim pentru Dividend King este 50 de ani).`,
      criteriaMet: [
        `${streak} ani consecutivi ≥ 50`,
        `Randament ${formatPercent(yieldPct)}`,
      ],
    };
  }

  if (streak >= 25) {
    return {
      id: 'dividend_aristocrat',
      label: 'Dividend Aristocrat',
      secondaryStyle: yieldPct >= 4.0 ? 'Randament mare' : 'Mixt',
      reason: `${streak} ani consecutivi de creștere a dividendului (între 25 și 49 de ani — statut Dividend Aristocrat).`,
      criteriaMet: [
        `${streak} ani consecutivi ≥ 25`,
        `Randament ${formatPercent(yieldPct)}`,
      ],
    };
  }

  if (yieldPct >= 4.0) {
    return {
      id: 'high_yield',
      label: 'Randament mare (High Yield)',
      secondaryStyle: 'Randament mare',
      reason:
        'Oferă venit curent ridicat (≥ 4%), potrivit investitorilor orientați spre cashflow imediat, cu acoperire sustenabilă.',
      criteriaMet: [
        `Randament ${formatPercent(yieldPct)} ≥ 4%`,
        payout > 0 ? `Payout ${formatPercent(payout, 1)}` : 'Acoperire stabilă',
      ],
    };
  }

  return {
    id: 'dividend_growth',
    label: 'Creștere a dividendului',
    secondaryStyle: 'Creștere',
    reason:
      'Randament inițial moderat (< 4%), dar cu ritm solid de creștere anuală a dividendului și payout redus care lasă loc de expansiune.',
    criteriaMet: [
      `Creștere 5A: ${formatPercent(cagr5Y, 1)}`,
      `${streak} ani consecutivi`,
    ],
  };
}

/**
 * Calculează capitalul necesar și randamentul necesar pentru obiectivul de venit pasiv lunar net.
 * Exemplu: „vreau 2.500 lei/lună din dividende”.
 */
export function calculatePassiveIncomeGoal(
  input: PassiveIncomeGoalInput,
): PassiveIncomeGoalResult {
  const monthlyNetTarget = Math.max(0, Number.isFinite(input.monthlyNetTarget) ? input.monthlyNetTarget : 0);
  const annualNetTarget = monthlyNetTarget * 12;
  const safeTax = Math.min(90, Math.max(0, Number.isFinite(input.effectiveTaxPercent) ? input.effectiveTaxPercent : 0));
  const safeYield = Math.max(0.1, Number.isFinite(input.assumedYieldPercent) ? input.assumedYieldPercent : 4);

  const annualGrossTarget = annualNetTarget / (1 - safeTax / 100);
  const requiredCapital = annualGrossTarget / (safeYield / 100);

  const currentPortfolioInGoalCurrency = convertCurrency(
    Math.max(0, input.currentPortfolioValueDisplay),
    input.currentPortfolioCurrency,
    input.goalCurrency,
  );
  const currentAnnualNetInGoalCurrency = convertCurrency(
    Math.max(0, input.currentAnnualNetDividendDisplay),
    input.currentPortfolioCurrency,
    input.goalCurrency,
  );
  const currentMonthlyNetInGoalCurrency = currentAnnualNetInGoalCurrency / 12;

  const progressPercent =
    monthlyNetTarget > 0
      ? Math.min(100, (currentMonthlyNetInGoalCurrency / monthlyNetTarget) * 100)
      : 0;
  const additionalCapitalNeeded = Math.max(0, requiredCapital - currentPortfolioInGoalCurrency);

  const requiredYieldOnCurrentCapital =
    currentPortfolioInGoalCurrency > 0 && annualGrossTarget > 0
      ? (annualGrossTarget / currentPortfolioInGoalCurrency) * 100
      : null;

  const scenarios = [3, 4, 5, 6, 7].map((yrYield) => ({
    yieldPercent: yrYield,
    requiredCapital: Number((annualGrossTarget / (yrYield / 100)).toFixed(2)),
  }));

  return {
    monthlyNetTarget: Number(monthlyNetTarget.toFixed(2)),
    annualNetTarget: Number(annualNetTarget.toFixed(2)),
    annualGrossTarget: Number(annualGrossTarget.toFixed(2)),
    requiredCapital: Number(requiredCapital.toFixed(2)),
    currentPortfolioInGoalCurrency: Number(currentPortfolioInGoalCurrency.toFixed(2)),
    currentMonthlyNetInGoalCurrency: Number(currentMonthlyNetInGoalCurrency.toFixed(2)),
    progressPercent: Number(progressPercent.toFixed(1)),
    additionalCapitalNeeded: Number(additionalCapitalNeeded.toFixed(2)),
    requiredYieldOnCurrentCapital:
      requiredYieldOnCurrentCapital !== null ? Number(requiredYieldOnCurrentCapital.toFixed(2)) : null,
    scenarios,
  };
}

/**
 * Construiește calendarul anual estimat al dividendelor (brut și net) pentru pozițiile din portofoliu.
 */
export function buildPortfolioDividendCalendar(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
): CalendarDividendEvent[] {
  const events: CalendarDividendEvent[] = [];

  for (const pos of positions) {
    const company = companiesByTicker[pos.ticker];
    if (!company || !company.dividend.paysDividend) continue;
    const { dividend } = company;
    if (!dividend.annualDividendPerShare || dividend.paymentMonths.length === 0) continue;

    const perPaymentNative =
      (pos.quantity * dividend.annualDividendPerShare) / dividend.paymentMonths.length;
    const perPaymentDisplay = convertCurrency(
      perPaymentNative,
      company.currency,
      displayCurrency,
    );
    const netCalc = calculateNetDividend(perPaymentDisplay, company.country, taxConfig);

    for (const monthIndex of dividend.paymentMonths) {
      events.push({
        monthIndex,
        monthName: MONTH_NAMES_RO[monthIndex - 1] ?? `Luna ${monthIndex}`,
        ticker: company.ticker,
        companyName: company.name,
        country: company.country,
        estimatedAmountDisplay: netCalc.grossAmount,
        netAmountDisplay: netCalc.netAmount,
        taxRatePercent: netCalc.taxPercent,
        payDateEstimate: `${MONTH_NAMES_RO[monthIndex - 1]} (estimat)`,
      });
    }
  }

  return events.sort(
    (a, b) => a.monthIndex - b.monthIndex || b.estimatedAmountDisplay - a.estimatedAmountDisplay,
  );
}

export interface DripSimulationParams {
  initialInvestment: number;
  monthlyContribution: number;
  initialSharePrice: number;
  dividendYieldPercent: number;
  dividendGrowthPercent: number;
  priceAppreciationPercent: number;
  years: 5 | 10 | 20 | 30;
}

/**
 * Simulator DRIP anual: compară portofoliul fără reinvestirea dividendelor
 * vs. cu reinvestirea automată a fiecărui dividend încasat.
 */
export function simulateDrip(params: DripSimulationParams): DripYearRow[] {
  const {
    initialInvestment,
    monthlyContribution,
    initialSharePrice,
    dividendYieldPercent,
    dividendGrowthPercent,
    priceAppreciationPercent,
    years,
  } = params;

  const safePrice = Math.max(1, initialSharePrice);
  const annualContribution = Math.max(0, monthlyContribution) * 12;
  const yieldDecimal = Math.max(0, dividendYieldPercent) / 100;
  const divGrowth = dividendGrowthPercent / 100;
  const priceGrowth = priceAppreciationPercent / 100;

  let sharesWithDrip = Math.max(0, initialInvestment) / safePrice;
  let sharesWithoutDrip = sharesWithDrip;
  let cashDividendsAccumulated = 0;
  let totalContributed = Math.max(0, initialInvestment);
  let sharePrice = safePrice;
  let dps = safePrice * yieldDecimal;

  const rows: DripYearRow[] = [];

  for (let y = 1; y <= years; y++) {
    // Creștere anuală de preț și dividend per acțiune
    sharePrice = sharePrice * (1 + priceGrowth);
    dps = dps * (1 + divGrowth);

    // Contribuții noi pe parcursul anului
    const newSharesFromContrib = annualContribution / sharePrice;
    sharesWithDrip += newSharesFromContrib;
    sharesWithoutDrip += newSharesFromContrib;
    totalContributed += annualContribution;

    // Dividende generate în anul respectiv
    const divWithDrip = sharesWithDrip * dps;
    const divWithoutDrip = sharesWithoutDrip * dps;

    // Cu DRIP: dividendele cumpără acțiuni suplimentare
    sharesWithDrip += divWithDrip / sharePrice;
    // Fără DRIP: dividendele rămân cash separat
    cashDividendsAccumulated += divWithoutDrip;

    rows.push({
      year: y,
      withoutDripValue: Number((sharesWithoutDrip * sharePrice + cashDividendsAccumulated).toFixed(2)),
      withDripValue: Number((sharesWithDrip * sharePrice).toFixed(2)),
      annualDividendWithDrip: Number(divWithDrip.toFixed(2)),
      totalShares: Number(sharesWithDrip.toFixed(2)),
      totalContributed: Number(totalContributed.toFixed(2)),
    });
  }

  return rows;
}

const SHORT_MONTHS_RO = [
  'Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun',
  'Iul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function computeHoldingsAtDate(
  sortedTx: Transaction[],
  targetIsoDate: string,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const tx of sortedTx) {
    if (tx.date > targetIsoDate) break;
    const ticker = tx.ticker.trim().toUpperCase();
    const cur = map.get(ticker) ?? 0;
    if (tx.type === 'SPLIT') {
      const factor = tx.splitRatio && tx.splitRatio > 0 ? tx.splitRatio : tx.quantity;
      if (cur > 0 && factor > 0) map.set(ticker, cur * factor);
    } else if (tx.type === 'STOCK_DIVIDEND') {
      map.set(ticker, cur + Math.max(0, tx.quantity));
    } else if (tx.type === 'BUY') {
      map.set(ticker, cur + tx.quantity);
    } else {
      map.set(ticker, Math.max(0, cur - tx.quantity));
    }
  }
  return map;
}

/**
 * Calculează venitul net după taxele pe țară și comisionul procentual al brokerului (ex: 0% - 5%).
 */
export function calculateNetDividendWithFees(
  grossAmount: number,
  country: string,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
  commissionPercent = 0,
): {
  grossAmount: number;
  taxAmount: number;
  commissionAmount: number;
  netAmount: number;
} {
  const taxCalc = calculateNetDividend(grossAmount, country, taxConfig);
  const safeFeePct = Math.max(0, Math.min(20, Number.isFinite(commissionPercent) ? commissionPercent : 0));
  const commissionAmount = Number(((taxCalc.netAmount * safeFeePct) / 100).toFixed(2));
  const netAmount = Number(Math.max(0, taxCalc.netAmount - commissionAmount).toFixed(2));
  return {
    grossAmount: taxCalc.grossAmount,
    taxAmount: taxCalc.taxAmount,
    commissionAmount,
    netAmount,
  };
}

/**
 * Construiește seria combinată de dividende REALIZATE (ultimele 12 luni, pe deținerile istorice la ex-date)
 * și PROGNOZATE (următoarele 12 luni + proiecție anuală pe 5 ani), deducând impozitul și comisionul brokerului.
 */
export function buildRealizedAndForecastedDividends(
  transactions: Transaction[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
  commissionPercent = 0,
  referenceDateIso = '2026-12-01',
): {
  monthly: RealizedForecastMonthPoint[];
  annual: RealizedForecastYearPoint[];
  totalRealized12MNet: number;
  totalForecast12MNet: number;
} {
  const sortedTx = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const refDate = new Date(`${referenceDateIso}T00:00:00Z`);
  const refYear = refDate.getUTCFullYear();
  const refMonth = refDate.getUTCMonth(); // 0..11

  const monthly: RealizedForecastMonthPoint[] = [];

  // 1. Ultimele 12 luni realizate (de la refMonth-11 până la refMonth)
  let totalRealized12MNet = 0;
  for (let offset = -11; offset <= 0; offset++) {
    const d = new Date(Date.UTC(refYear, refMonth + offset, 15));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const monthKey = `${y}-${String(m).padStart(2, '0')}`;
    const label = `${SHORT_MONTHS_RO[m - 1]} ${String(y).slice(-2)}`;

    let grossSum = 0;
    let taxSum = 0;
    let commSum = 0;
    let netSum = 0;

    for (const company of Object.values(companiesByTicker)) {
      if (!company.dividend.paysDividend) continue;
      // Căutăm plăți din istoric în luna curentă
      const matchingHist = company.dividend.history.filter(
        (h) => h.payDate.startsWith(monthKey) || h.exDate.startsWith(monthKey),
      );
      if (matchingHist.length > 0) {
        for (const h of matchingHist) {
          const holdings = computeHoldingsAtDate(sortedTx, h.exDate);
          const qty = holdings.get(company.ticker.toUpperCase()) ?? 0;
          if (qty <= 0) continue;
          const grossDisplay = convertCurrencyAtDate(
            qty * h.amountPerShare,
            h.currency,
            displayCurrency,
            h.payDate,
          );
          const fees = calculateNetDividendWithFees(
            grossDisplay,
            company.country,
            taxConfig,
            commissionPercent,
          );
          grossSum += fees.grossAmount;
          taxSum += fees.taxAmount;
          commSum += fees.commissionAmount;
          netSum += fees.netAmount;
        }
      } else if (
        company.dividend.annualDividendPerShare &&
        company.dividend.paymentMonths.includes(m)
      ) {
        // Fallback estimat istoric pentru luni din 2025 înainte de înregistrările 2026
        const checkIso = `${monthKey}-10`;
        const holdings = computeHoldingsAtDate(sortedTx, checkIso);
        const qty = holdings.get(company.ticker.toUpperCase()) ?? 0;
        if (qty > 0) {
          const perPay =
            (qty * company.dividend.annualDividendPerShare) /
            Math.max(1, company.dividend.paymentMonths.length);
          const grossDisplay = convertCurrencyAtDate(
            perPay,
            company.currency,
            displayCurrency,
            checkIso,
          );
          const fees = calculateNetDividendWithFees(
            grossDisplay,
            company.country,
            taxConfig,
            commissionPercent,
          );
          grossSum += fees.grossAmount;
          taxSum += fees.taxAmount;
          commSum += fees.commissionAmount;
          netSum += fees.netAmount;
        }
      }
    }

    totalRealized12MNet += netSum;
    monthly.push({
      monthKey,
      label,
      kind: 'realizat',
      grossAmountDisplay: Number(grossSum.toFixed(2)),
      taxAmountDisplay: Number(taxSum.toFixed(2)),
      commissionAmountDisplay: Number(commSum.toFixed(2)),
      netAmountDisplay: Number(netSum.toFixed(2)),
    });
  }

  // 2. Următoarele 12 luni prognozate pe baza pozițiilor curente
  const currentHoldings = computeHoldingsAtDate(sortedTx, '9999-12-31');
  let totalForecast12MNet = 0;

  for (let offset = 1; offset <= 12; offset++) {
    const d = new Date(Date.UTC(refYear, refMonth + offset, 15));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const monthKey = `${y}-${String(m).padStart(2, '0')}`;
    const label = `${SHORT_MONTHS_RO[m - 1]} ${String(y).slice(-2)}`;

    let grossSum = 0;
    let taxSum = 0;
    let commSum = 0;
    let netSum = 0;

    for (const [ticker, qty] of currentHoldings.entries()) {
      if (qty <= 0) continue;
      const company = companiesByTicker[ticker];
      if (!company || !company.dividend.paysDividend || !company.dividend.annualDividendPerShare) {
        continue;
      }
      if (!company.dividend.paymentMonths.includes(m)) continue;
      const perPayNative =
        (qty * company.dividend.annualDividendPerShare) /
        Math.max(1, company.dividend.paymentMonths.length);
      const rateUsd = SPOT_FX_TO_USD[company.currency];
      const dispUsd = SPOT_FX_TO_USD[displayCurrency];
      const grossDisplay = dispUsd > 0 ? (perPayNative * rateUsd) / dispUsd : perPayNative;
      const fees = calculateNetDividendWithFees(
        grossDisplay,
        company.country,
        taxConfig,
        commissionPercent,
      );
      grossSum += fees.grossAmount;
      taxSum += fees.taxAmount;
      commSum += fees.commissionAmount;
      netSum += fees.netAmount;
    }

    totalForecast12MNet += netSum;
    monthly.push({
      monthKey,
      label,
      kind: 'prognozat',
      grossAmountDisplay: Number(grossSum.toFixed(2)),
      taxAmountDisplay: Number(taxSum.toFixed(2)),
      commissionAmountDisplay: Number(commSum.toFixed(2)),
      netAmountDisplay: Number(netSum.toFixed(2)),
    });
  }

  // 3. Seria anuală (anul curent realizat/curent + 5 ani prognozați cu CAGR conservator)
  let baseAnnualGross = 0;
  let baseAnnualNet = 0;
  let weightedCagrSum = 0;
  for (const [ticker, qty] of currentHoldings.entries()) {
    if (qty <= 0) continue;
    const company = companiesByTicker[ticker];
    if (!company || !company.dividend.paysDividend || !company.dividend.annualDividendPerShare) continue;
    const nativeAnnual = qty * company.dividend.annualDividendPerShare;
    const grossDisplay = convertCurrency(nativeAnnual, company.currency, displayCurrency);
    const fees = calculateNetDividendWithFees(grossDisplay, company.country, taxConfig, commissionPercent);
    baseAnnualGross += fees.grossAmount;
    baseAnnualNet += fees.netAmount;
    const cappedCagr = Math.max(-10, Math.min(14, company.dividend.cagr5Y ?? 4));
    weightedCagrSum += fees.netAmount * (cappedCagr / 100);
  }
  const avgGrowthRate = baseAnnualNet > 0 ? weightedCagrSum / baseAnnualNet : 0.04;

  const annual: RealizedForecastYearPoint[] = [
    {
      year: refYear,
      kind: 'realizat',
      grossAmountDisplay: Number(
        monthly
          .filter((p) => p.kind === 'realizat')
          .reduce((s, p) => s + p.grossAmountDisplay, 0)
          .toFixed(2),
      ),
      netAmountDisplay: Number(totalRealized12MNet.toFixed(2)),
    },
  ];

  for (let yOff = 1; yOff <= 5; yOff++) {
    const factor = Math.pow(1 + avgGrowthRate, yOff - 1);
    annual.push({
      year: refYear + yOff,
      kind: 'prognozat',
      grossAmountDisplay: Number((baseAnnualGross * factor).toFixed(2)),
      netAmountDisplay: Number((baseAnnualNet * factor).toFixed(2)),
    });
  }

  return {
    monthly,
    annual,
    totalRealized12MNet: Number(totalRealized12MNet.toFixed(2)),
    totalForecast12MNet: Number(totalForecast12MNet.toFixed(2)),
  };
}

/**
 * Calculează creșterea medie ponderată a dividendelor față de anul trecut (YoY %) în portofoliu.
 */
export function computePortfolioYoyDividendGrowth(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  supplementsByTicker: Record<string, CompanySeekingAlphaSupplement>,
): number | null {
  let weightedSum = 0;
  let totalAnnualDiv = 0;

  for (const pos of positions) {
    if (pos.estimatedAnnualDividendDisplay <= 0) continue;
    const sup = supplementsByTicker[pos.ticker];
    const comp = companiesByTicker[pos.ticker];
    const yoyPct =
      sup?.dividendChange?.changePercent ??
      comp?.dividend.cagr5Y ??
      null;
    if (yoyPct === null) continue;
    weightedSum += pos.estimatedAnnualDividendDisplay * yoyPct;
    totalAnnualDiv += pos.estimatedAnnualDividendDisplay;
  }

  if (totalAnnualDiv <= 0) return null;
  return Number((weightedSum / totalAnnualDiv).toFixed(2));
}

/**
 * Construiește calendarul automat unificat cu date importante:
 * Ex-dividend, Plată dividend, Raportări financiare (Earnings) și Scindări / Acțiuni gratuite.
 */
export function buildUnifiedKeyDatesCalendar(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  supplementsByTicker: Record<string, CompanySeekingAlphaSupplement>,
  displayCurrency: CurrencyCode,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
  commissionPercent = 0,
  watchlistTickers: Set<string> = new Set(),
): UnifiedCalendarEvent[] {
  const posMap = new Map(positions.map((p) => [p.ticker.toUpperCase(), p]));
  const events: UnifiedCalendarEvent[] = [];

  for (const company of Object.values(companiesByTicker)) {
    const ticker = company.ticker.toUpperCase();
    const pos = posMap.get(ticker);
    const inPortfolio = Boolean(pos);
    const inWatchlist = watchlistTickers.has(ticker);
    if (!inPortfolio && !inWatchlist && positions.length > 0) {
      // Dacă utilizatorul are portofoliu activ, arătăm pozițiile + watchlist + scindările notabile din univers
      const hasSplit = (supplementsByTicker[company.ticker]?.splitEvents ?? []).length > 0;
      if (!hasSplit) continue;
    }

    const sup = supplementsByTicker[company.ticker];
    const perPayGrossDisplay =
      pos && company.dividend.paysDividend && company.dividend.annualDividendPerShare
        ? convertCurrency(
            (pos.quantity * company.dividend.annualDividendPerShare) /
              Math.max(1, company.dividend.paymentMonths.length),
            company.currency,
            displayCurrency,
          )
        : 0;
    const perPayNet =
      perPayGrossDisplay > 0
        ? calculateNetDividendWithFees(
            perPayGrossDisplay,
            company.country,
            taxConfig,
            commissionPercent,
          ).netAmount
        : undefined;

    if (company.dividend.paysDividend && company.dividend.nextExDate) {
      events.push({
        id: `ex-${company.ticker}-${company.dividend.nextExDate}`,
        date: company.dividend.nextExDate,
        type: 'ex_dividend',
        ticker: company.ticker,
        companyName: company.name,
        inPortfolio,
        titleRo: `Ex-dividend ${company.ticker}`,
        detailRo: `Trebuie să deții acțiunea înainte de această zi pentru a primi următoarea tranșă (${company.dividend.frequency ?? 'Periodic'}).`,
        estimatedNetDisplay: perPayNet,
        source: company.source,
      });
    }

    if (company.dividend.paysDividend && company.dividend.nextPayDate) {
      events.push({
        id: `pay-${company.ticker}-${company.dividend.nextPayDate}`,
        date: company.dividend.nextPayDate,
        type: 'payment',
        ticker: company.ticker,
        companyName: company.name,
        inPortfolio,
        titleRo: `Plată dividend ${company.ticker}`,
        detailRo:
          perPayNet !== undefined
            ? `Estimare netă încasată după taxe și comision pentru cele ${formatNumber(pos?.quantity ?? 0, 2)} unități.`
            : `Distribuție programată (${company.dividend.frequency ?? 'Periodic'}).`,
        estimatedNetDisplay: perPayNet,
        source: company.source,
      });
    }

    if (company.nextEarningsDate) {
      const eNote = sup?.earningsCalendarNote;
      events.push({
        id: `earn-${company.ticker}-${company.nextEarningsDate}`,
        date: company.nextEarningsDate,
        type: 'earnings',
        ticker: company.ticker,
        companyName: company.name,
        inPortfolio,
        titleRo: `Raport financiar ${company.ticker}`,
        detailRo: eNote
          ? `Consens EPS: ${eNote.expectedEps !== null ? eNote.expectedEps : UNAVAILABLE_LABEL} ${company.currency} · ${eNote.whisperFocusRo}`
          : 'Publicare rezultate trimestriale / anuale.',
        source: sup?.source ?? company.source,
      });
    }

    for (const sp of sup?.splitEvents ?? []) {
      events.push({
        id: `split-${company.ticker}-${sp.effectiveDate}`,
        date: sp.effectiveDate,
        type: 'split',
        ticker: company.ticker,
        companyName: company.name,
        inPortfolio,
        titleRo:
          sp.eventType === 'STOCK_DIVIDEND'
            ? `Acțiuni gratuite ${company.ticker} (${sp.ratioLabel})`
            : `Scindare ${company.ticker} (${sp.ratioLabel})`,
        detailRo: sp.noteRo,
        source: sp.source,
      });
    }
  }

  return events.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Detectează și ordonează schimbările recente ale politicii de dividende (crescut / tăiat / suspendat).
 */
export function detectPortfolioDividendChanges(
  companies: CompanyProfile[],
  positions: PortfolioPosition[],
  supplementsByTicker: Record<string, CompanySeekingAlphaSupplement>,
): Array<DividendChangeEvent & { inPortfolio: boolean }> {
  const heldSet = new Set(positions.map((p) => p.ticker.toUpperCase()));
  const events: Array<DividendChangeEvent & { inPortfolio: boolean }> = [];

  for (const company of companies) {
    const change = supplementsByTicker[company.ticker]?.dividendChange;
    if (!change) continue;
    events.push({
      ...change,
      inPortfolio: heldSet.has(company.ticker.toUpperCase()),
    });
  }

  return events.sort((a, b) => {
    if (a.inPortfolio !== b.inPortfolio) return a.inPortfolio ? -1 : 1;
    // Prioritizăm tăierile/suspendările ca avertisment vizual clar
    const severityRank = (t: DividendChangeEvent['changeType']) =>
      t === 'suspendat' ? 0 : t === 'taiat' ? 1 : t === 'crescut' ? 2 : 3;
    const rankDiff = severityRank(a.changeType) - severityRank(b.changeType);
    if (rankDiff !== 0) return rankDiff;
    return b.effectiveDate.localeCompare(a.effectiveDate);
  });
}

/**
 * Proiectează venitul lunar estimat din dividende pentru următoarele 12 luni calendaristice
 * exclusiv pe baza deținerilor curente din portofoliu, cu defalcare brut / impozit / comision / net
 * și contribuția fiecărei companii în fiecare lună.
 */
export function buildNext12MonthsDividendProjection(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
  commissionPercent = 0,
  referenceDateIso = '2026-12-01',
): Next12MonthsDividendProjection {
  const refDate = new Date(`${referenceDateIso}T00:00:00Z`);
  const refYear = Number.isNaN(refDate.getTime()) ? 2026 : refDate.getUTCFullYear();
  const refMonth = Number.isNaN(refDate.getTime()) ? 11 : refDate.getUTCMonth(); // 0..11

  const months: Next12MonthDividendPoint[] = [];
  let cumulativeGross = 0;
  let cumulativeNet = 0;
  let totalTax12M = 0;
  let totalCommission12M = 0;

  for (let offset = 1; offset <= 12; offset++) {
    const d = new Date(Date.UTC(refYear, refMonth + offset, 15));
    const year = d.getUTCFullYear();
    const monthIndex = d.getUTCMonth() + 1;
    const monthKey = `${year}-${String(monthIndex).padStart(2, '0')}`;
    const shortLabel = `${SHORT_MONTHS_RO[monthIndex - 1]} ${String(year).slice(-2)}`;
    const fullLabel = `${MONTH_NAMES_RO[monthIndex - 1] ?? `Luna ${monthIndex}`} ${year}`;

    const items: Next12MonthDividendItem[] = [];
    let grossSum = 0;
    let taxSum = 0;
    let commSum = 0;
    let netSum = 0;

    for (const pos of positions) {
      if (pos.quantity <= 0) continue;
      const company = companiesByTicker[pos.ticker];
      if (!company || !company.dividend.paysDividend) continue;
      const { dividend } = company;
      if (!dividend.annualDividendPerShare || dividend.paymentMonths.length === 0) continue;
      if (!dividend.paymentMonths.includes(monthIndex)) continue;

      const perPayNative =
        (pos.quantity * dividend.annualDividendPerShare) / dividend.paymentMonths.length;
      const grossDisplay = convertCurrency(perPayNative, company.currency, displayCurrency);
      const fees = calculateNetDividendWithFees(
        grossDisplay,
        company.country,
        taxConfig,
        commissionPercent,
      );

      grossSum += fees.grossAmount;
      taxSum += fees.taxAmount;
      commSum += fees.commissionAmount;
      netSum += fees.netAmount;

      items.push({
        ticker: company.ticker,
        companyName: company.name,
        country: company.country,
        grossAmountDisplay: fees.grossAmount,
        taxAmountDisplay: fees.taxAmount,
        commissionAmountDisplay: fees.commissionAmount,
        netAmountDisplay: fees.netAmount,
      });
    }

    items.sort((a, b) => b.netAmountDisplay - a.netAmountDisplay || a.ticker.localeCompare(b.ticker));

    cumulativeGross += grossSum;
    cumulativeNet += netSum;
    totalTax12M += taxSum;
    totalCommission12M += commSum;

    months.push({
      monthOffset: offset,
      year,
      monthIndex,
      monthKey,
      shortLabel,
      fullLabel,
      grossAmountDisplay: Number(grossSum.toFixed(2)),
      taxAmountDisplay: Number(taxSum.toFixed(2)),
      commissionAmountDisplay: Number(commSum.toFixed(2)),
      netAmountDisplay: Number(netSum.toFixed(2)),
      cumulativeGrossDisplay: Number(cumulativeGross.toFixed(2)),
      cumulativeNetDisplay: Number(cumulativeNet.toFixed(2)),
      items,
    });
  }

  let peakMonth: Next12MonthsDividendProjection['peakMonth'] = null;
  for (const m of months) {
    if (m.grossAmountDisplay <= 0) continue;
    if (!peakMonth || m.netAmountDisplay > peakMonth.netAmountDisplay) {
      peakMonth = {
        label: m.fullLabel,
        netAmountDisplay: m.netAmountDisplay,
        grossAmountDisplay: m.grossAmountDisplay,
      };
    }
  }

  const totalGross12M = Number(cumulativeGross.toFixed(2));
  const totalNet12M = Number(cumulativeNet.toFixed(2));

  return {
    startMonthKey: months[0]?.monthKey ?? '',
    months,
    totalGross12M,
    totalTax12M: Number(totalTax12M.toFixed(2)),
    totalCommission12M: Number(totalCommission12M.toFixed(2)),
    totalNet12M,
    averageMonthlyGross: Number((totalGross12M / 12).toFixed(2)),
    averageMonthlyNet: Number((totalNet12M / 12).toFixed(2)),
    peakMonth,
  };
}

function classifyYieldHeatmapTier(yieldPct: number | null): DividendYieldHeatmapTier {
  if (yieldPct === null || yieldPct <= 0) return 'none';
  if (yieldPct < 1.5) return 'low';
  if (yieldPct < 3.5) return 'moderate';
  if (yieldPct < 5.5) return 'high';
  return 'very_high';
}

/**
 * Construiește datele pentru harta termică a randamentelor de dividend pe deținerile curente din portofoliu.
 */
export function buildDividendYieldHeatmap(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
  commissionPercent = 0,
): DividendYieldHeatmapSummary {
  const rawRows = positions.map((pos) => {
    const company = companiesByTicker[pos.ticker];
    const pays = Boolean(company?.dividend.paysDividend);
    const currentYieldPercent = pays
      ? company?.dividend.yieldPercent ??
        (pos.marketValueDisplay > 0
          ? Number(((pos.estimatedAnnualDividendDisplay / pos.marketValueDisplay) * 100).toFixed(2))
          : 0)
      : null;

    const gross = Math.max(0, pos.estimatedAnnualDividendDisplay);
    const fees =
      gross > 0
        ? calculateNetDividendWithFees(gross, pos.country, taxConfig, commissionPercent)
        : { netAmount: 0 };

    return {
      ticker: pos.ticker,
      companyName: pos.companyName,
      sector: pos.sector,
      country: pos.country,
      currentYieldPercent:
        currentYieldPercent !== null ? Number(currentYieldPercent.toFixed(2)) : null,
      yieldOnCostPercent:
        pays && typeof pos.yieldOnCostPercent === 'number'
          ? Number(pos.yieldOnCostPercent.toFixed(2))
          : null,
      weightPercent: Number(pos.weightPercent.toFixed(2)),
      marketValueDisplay: Number(pos.marketValueDisplay.toFixed(2)),
      annualGrossDisplay: Number(gross.toFixed(2)),
      annualNetDisplay: Number(fees.netAmount.toFixed(2)),
      tier: classifyYieldHeatmapTier(currentYieldPercent),
    };
  });

  const totalAnnualNetDisplay = Number(
    rawRows.reduce((s, r) => s + r.annualNetDisplay, 0).toFixed(2),
  );
  const totalAnnualGross = rawRows.reduce((s, r) => s + r.annualGrossDisplay, 0);
  const totalValue = rawRows.reduce((s, r) => s + r.marketValueDisplay, 0);

  const items: DividendYieldHeatmapItem[] = rawRows
    .map((r) => ({
      ...r,
      incomeSharePercent:
        totalAnnualNetDisplay > 0
          ? Number(((r.annualNetDisplay / totalAnnualNetDisplay) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => {
      const ya = a.currentYieldPercent ?? -1;
      const yb = b.currentYieldPercent ?? -1;
      return yb - ya || b.annualNetDisplay - a.annualNetDisplay;
    });

  const payingItems = items.filter((i) => i.currentYieldPercent !== null && i.currentYieldPercent > 0);
  const topYieldAsset = payingItems[0] ?? null;
  const topIncomeAsset =
    payingItems.length > 0
      ? [...payingItems].sort((a, b) => b.annualNetDisplay - a.annualNetDisplay)[0]
      : null;

  return {
    items,
    weightedAvgYieldPercent:
      totalValue > 0 ? Number(((totalAnnualGross / totalValue) * 100).toFixed(2)) : 0,
    topYieldAsset,
    topIncomeAsset,
    payingCount: payingItems.length,
    nonPayingCount: items.length - payingItems.length,
    totalAnnualNetDisplay,
  };
}

function adjustToBusinessDayUtc(year: number, monthIndex: number, rawDay: number): Date {
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(daysInMonth, Math.round(rawDay)));
  const d = new Date(Date.UTC(year, monthIndex - 1, clampedDay));
  const dow = d.getUTCDay();
  if (dow === 6) {
    // Sâmbătă -> vineri dacă trece de finalul lunii, altfel luni
    if (clampedDay + 2 <= daysInMonth) d.setUTCDate(clampedDay + 2);
    else d.setUTCDate(Math.max(1, clampedDay - 1));
  } else if (dow === 0) {
    // Duminică -> luni dacă rămâne în lună, altfel vineri
    if (clampedDay + 1 <= daysInMonth) d.setUTCDate(clampedDay + 1);
    else d.setUTCDate(Math.max(1, clampedDay - 2));
  }
  return d;
}

function medianDay(days: number[], fallback: number): number {
  if (days.length === 0) return fallback;
  const sorted = [...days].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Generează datele estimate Ex-Dividend și Plată pe un orizont calendaristic (ex: luna curentă + 12 luni)
 * analizând tiparele istorice (ziua din lună și decalajul ex-date -> pay-date) din istoricul fiecărei companii,
 * completate cu datele anunțate (`nextExDate` / `nextPayDate`) când există.
 */
export function buildHistoricalPatternDividendCalendar(
  positions: PortfolioPosition[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
  taxConfig: DividendTaxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
  commissionPercent = 0,
  referenceDateIso = '2026-12-01',
  horizonMonths = 12,
): DividendPatternDateMarker[] {
  const refDate = new Date(`${referenceDateIso}T00:00:00Z`);
  const refYear = Number.isNaN(refDate.getTime()) ? 2026 : refDate.getUTCFullYear();
  const refMonth0 = Number.isNaN(refDate.getTime()) ? 11 : refDate.getUTCMonth();

  const markers: DividendPatternDateMarker[] = [];
  const seenKeys = new Set<string>();

  const startIso = `${refYear}-${String(refMonth0 + 1).padStart(2, '0')}-01`;
  const endD = new Date(Date.UTC(refYear, refMonth0 + horizonMonths + 1, 0));
  const endIso = endD.toISOString().slice(0, 10);

  const pushMarker = (marker: DividendPatternDateMarker) => {
    if (marker.date < startIso || marker.date > endIso) return;
    const dedupeKey = `${marker.date}|${marker.type}|${marker.ticker}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    markers.push(marker);
  };

  for (const pos of positions) {
    if (pos.quantity <= 0) continue;
    const company = companiesByTicker[pos.ticker];
    if (!company || !company.dividend.paysDividend) continue;
    const { dividend } = company;
    if (!dividend.annualDividendPerShare || dividend.paymentMonths.length === 0) continue;

    const perPayNative =
      (pos.quantity * dividend.annualDividendPerShare) / dividend.paymentMonths.length;
    const grossDisplay = convertCurrency(perPayNative, company.currency, displayCurrency);
    const fees = calculateNetDividendWithFees(
      grossDisplay,
      company.country,
      taxConfig,
      commissionPercent,
    );

    // Extragem tipare din istoricul dividendelor
    const histPairs = dividend.history.map((h) => {
      const exD = new Date(`${h.exDate}T00:00:00Z`);
      const payD = new Date(`${h.payDate}T00:00:00Z`);
      return {
        exDate: h.exDate,
        payDate: h.payDate,
        exMonth: exD.getUTCMonth() + 1,
        exDay: exD.getUTCDate(),
        payMonth: payD.getUTCMonth() + 1,
        payDay: payD.getUTCDate(),
        exPriorMonth:
          exD.getUTCFullYear() < payD.getUTCFullYear() ||
          (exD.getUTCFullYear() === payD.getUTCFullYear() &&
            exD.getUTCMonth() < payD.getUTCMonth()),
      };
    });

    const fallbackPayDay = medianDay(
      histPairs.map((p) => p.payDay),
      15,
    );
    const fallbackExDay = medianDay(
      histPairs.map((p) => p.exDay),
      dividend.frequency === 'Lunar' ? 30 : 10,
    );
    const mostlyPriorMonthEx =
      histPairs.filter((p) => p.exPriorMonth).length > histPairs.length / 2;

    // 1. Adăugăm datele anunțate explicit dacă se află în fereastră
    if (dividend.nextExDate) {
      const d = new Date(`${dividend.nextExDate}T00:00:00Z`);
      if (!Number.isNaN(d.getTime())) {
        pushMarker({
          id: `pat-ex-ann-${company.ticker}-${dividend.nextExDate}`,
          date: dividend.nextExDate,
          year: d.getUTCFullYear(),
          monthIndex: d.getUTCMonth() + 1,
          dayOfMonth: d.getUTCDate(),
          type: 'ex_dividend',
          ticker: company.ticker,
          companyName: company.name,
          country: company.country,
          estimatedGrossDisplay: fees.grossAmount,
          estimatedNetDisplay: fees.netAmount,
          basisRo: 'Dată ex-dividend anunțată oficial pentru următoarea distribuție.',
          historicalRefDate: histPairs[histPairs.length - 1]?.exDate ?? null,
          confidence: 'anuntat',
        });
      }
    }

    if (dividend.nextPayDate) {
      const d = new Date(`${dividend.nextPayDate}T00:00:00Z`);
      if (!Number.isNaN(d.getTime())) {
        pushMarker({
          id: `pat-pay-ann-${company.ticker}-${dividend.nextPayDate}`,
          date: dividend.nextPayDate,
          year: d.getUTCFullYear(),
          monthIndex: d.getUTCMonth() + 1,
          dayOfMonth: d.getUTCDate(),
          type: 'payment',
          ticker: company.ticker,
          companyName: company.name,
          country: company.country,
          estimatedGrossDisplay: fees.grossAmount,
          estimatedNetDisplay: fees.netAmount,
          basisRo: 'Dată de plată anunțată oficial pentru următoarea distribuție.',
          historicalRefDate: histPairs[histPairs.length - 1]?.payDate ?? null,
          confidence: 'anuntat',
        });
      }
    }

    // 2. Proiectăm restul lunilor pe baza tiparului istoric (paymentMonths + istoricul exDate/payDate)
    for (let offset = 0; offset <= horizonMonths; offset++) {
      const base = new Date(Date.UTC(refYear, refMonth0 + offset, 15));
      const payYear = base.getUTCFullYear();
      const payMonth = base.getUTCMonth() + 1;

      if (!dividend.paymentMonths.includes(payMonth)) continue;

      const monthMatches = histPairs.filter((p) => p.payMonth === payMonth);
      const refPair = monthMatches[monthMatches.length - 1] ?? null;

      // Dacă nu există deja o plată anunțată în această lună/an pentru ticker, proiectăm din tipar
      const payYm = `${payYear}-${String(payMonth).padStart(2, '0')}`;
      const hasAnnouncedPayInMonth =
        dividend.nextPayDate?.startsWith(payYm) ?? false;

      if (!hasAnnouncedPayInMonth) {
        const payDayGuess =
          monthMatches.length > 0
            ? medianDay(
                monthMatches.map((m) => m.payDay),
                fallbackPayDay,
              )
            : fallbackPayDay;
        const payDateObj = adjustToBusinessDayUtc(payYear, payMonth, payDayGuess);
        const payDateIso = payDateObj.toISOString().slice(0, 10);

        pushMarker({
          id: `pat-pay-${company.ticker}-${payDateIso}`,
          date: payDateIso,
          year: payDateObj.getUTCFullYear(),
          monthIndex: payDateObj.getUTCMonth() + 1,
          dayOfMonth: payDateObj.getUTCDate(),
          type: 'payment',
          ticker: company.ticker,
          companyName: company.name,
          country: company.country,
          estimatedGrossDisplay: fees.grossAmount,
          estimatedNetDisplay: fees.netAmount,
          basisRo: refPair
            ? `Tipar istoric (${dividend.frequency ?? 'Periodic'}): referință ${refPair.payDate} (ziua ~${payDayGuess}).`
            : `Tipar istoric (${dividend.frequency ?? 'Periodic'}): plata estimată în jurul zilei ${payDayGuess}.`,
          historicalRefDate: refPair?.payDate ?? null,
          confidence: 'istoric',
        });
      }

      // Determinăm luna și ziua ex-dividend aferentă acestei plăți
      const isExPrior = refPair ? refPair.exPriorMonth : mostlyPriorMonthEx;
      const exMonthDate = new Date(
        Date.UTC(payYear, payMonth - 1 - (isExPrior ? 1 : 0), 15),
      );
      const exYear = exMonthDate.getUTCFullYear();
      const exMonth = exMonthDate.getUTCMonth() + 1;
      const exYm = `${exYear}-${String(exMonth).padStart(2, '0')}`;
      const hasAnnouncedExInMonth = dividend.nextExDate?.startsWith(exYm) ?? false;

      if (!hasAnnouncedExInMonth) {
        const exDayGuess =
          monthMatches.length > 0
            ? medianDay(
                monthMatches.map((m) => m.exDay),
                fallbackExDay,
              )
            : fallbackExDay;
        const exDateObj = adjustToBusinessDayUtc(exYear, exMonth, exDayGuess);
        const exDateIso = exDateObj.toISOString().slice(0, 10);

        pushMarker({
          id: `pat-ex-${company.ticker}-${exDateIso}`,
          date: exDateIso,
          year: exDateObj.getUTCFullYear(),
          monthIndex: exDateObj.getUTCMonth() + 1,
          dayOfMonth: exDateObj.getUTCDate(),
          type: 'ex_dividend',
          ticker: company.ticker,
          companyName: company.name,
          country: company.country,
          estimatedGrossDisplay: fees.grossAmount,
          estimatedNetDisplay: fees.netAmount,
          basisRo: refPair
            ? `Tipar istoric ex-date (${dividend.frequency ?? 'Periodic'}): referință ${refPair.exDate}.`
            : `Tipar istoric ex-date: estimat în jurul zilei ${exDayGuess}.`,
          historicalRefDate: refPair?.exDate ?? null,
          confidence: 'istoric',
        });
      }
    }
  }

  return markers.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.type === b.type ? a.ticker.localeCompare(b.ticker) : a.type === 'ex_dividend' ? -1 : 1),
  );
}

export interface PortfolioDripSimulationOptions {
  positions: PortfolioPosition[];
  companiesByTicker: Record<string, CompanyProfile>;
  displayCurrency: CurrencyCode;
  years: 1 | 3 | 5 | 10 | 20;
  taxConfig?: DividendTaxConfig;
  commissionPercent?: number;
  includeTaxesAndFees?: boolean;
  annualPriceGrowthPercent?: number;
  annualDividendGrowthPercent?: number;
}

/**
 * Simulează efectul de dobândă compusă (DRIP) direct pe deținerile curente din portofoliu,
 * presupunând că toate dividendele încasate sunt reinvestite automat la prețurile curente de piață
 * (sau ajustate opțional cu creșterea anuală a prețului și dividendului).
 */
export function simulatePortfolioHoldingsDrip(
  options: PortfolioDripSimulationOptions,
): PortfolioDripSimulationResult {
  const {
    positions,
    companiesByTicker,
    displayCurrency,
    years,
    taxConfig = DEFAULT_DIVIDEND_TAX_CONFIG,
    commissionPercent = 0,
    includeTaxesAndFees = true,
    annualPriceGrowthPercent = 0,
    annualDividendGrowthPercent = 0,
  } = options;

  const safeYears = Math.max(1, Math.round(years));
  const priceGrowth = annualPriceGrowthPercent / 100;
  const divGrowth = annualDividendGrowthPercent / 100;

  interface HoldingState {
    ticker: string;
    companyName: string;
    paysDividend: boolean;
    safePrice: number;
    initialShares: number;
    sharesWithDrip: number;
    cashWithoutDrip: number;
    dps0Display: number;
    payoutsPerYear: number;
    netFactor: number;
    initialValueDisplay: number;
    initialAnnualDividendDisplay: number;
    lastAnnualDivWithDrip: number;
  }

  const states: HoldingState[] = [];
  for (const pos of positions) {
    if (pos.quantity <= 0) continue;
    const company = companiesByTicker[pos.ticker];
    const priceRaw = company
      ? convertCurrency(company.currentPrice, company.currency, displayCurrency)
      : pos.marketValueDisplay / pos.quantity;
    const safePrice =
      priceRaw > 0 ? priceRaw : Math.max(0.01, pos.marketValueDisplay / pos.quantity);

    const pays = Boolean(
      company?.dividend.paysDividend &&
        company.dividend.annualDividendPerShare !== null &&
        company.dividend.annualDividendPerShare > 0,
    );
    const dps0Display =
      pays && company && company.dividend.annualDividendPerShare !== null
        ? convertCurrency(company.dividend.annualDividendPerShare, company.currency, displayCurrency)
        : 0;
    const payoutsPerYear =
      pays && company ? Math.max(1, company.dividend.paymentMonths.length || 4) : 0;

    const netFactor =
      pays && includeTaxesAndFees
        ? calculateNetDividendWithFees(
            100,
            company?.country ?? pos.country,
            taxConfig,
            commissionPercent,
          ).netAmount / 100
        : 1;

    const initialValueDisplay = pos.quantity * safePrice;
    const initialAnnualDividendDisplay = pays ? pos.quantity * dps0Display * netFactor : 0;

    states.push({
      ticker: pos.ticker,
      companyName: pos.companyName,
      paysDividend: pays,
      safePrice,
      initialShares: pos.quantity,
      sharesWithDrip: pos.quantity,
      cashWithoutDrip: 0,
      dps0Display,
      payoutsPerYear,
      netFactor,
      initialValueDisplay,
      initialAnnualDividendDisplay,
      lastAnnualDivWithDrip: initialAnnualDividendDisplay,
    });
  }

  const initialPortfolioValue = Number(
    states.reduce((s, st) => s + st.initialValueDisplay, 0).toFixed(2),
  );
  const initialAnnualDividend = Number(
    states.reduce((s, st) => s + st.initialAnnualDividendDisplay, 0).toFixed(2),
  );

  const yearlyRows: DripYearRow[] = [];

  for (let y = 1; y <= safeYears; y++) {
    let totalWithoutDrip = 0;
    let totalWithDrip = 0;
    let totalAnnualDivWithDrip = 0;
    let totalShares = 0;

    for (const st of states) {
      const priceY = Math.max(0.01, st.safePrice * Math.pow(1 + priceGrowth, y));

      if (st.paysDividend && st.payoutsPerYear > 0) {
        const dpsY = st.dps0Display * Math.pow(1 + divGrowth, y);
        const perPeriodDpsNet = (dpsY / st.payoutsPerYear) * st.netFactor;

        let annualDivWithDrip = 0;
        for (let p = 0; p < st.payoutsPerYear; p++) {
          const periodDiv = st.sharesWithDrip * perPeriodDpsNet;
          st.sharesWithDrip += periodDiv / priceY;
          annualDivWithDrip += periodDiv;
        }

        const annualDivWithoutDrip = st.initialShares * dpsY * st.netFactor;
        st.cashWithoutDrip += annualDivWithoutDrip;
        st.lastAnnualDivWithDrip = annualDivWithDrip;

        totalAnnualDivWithDrip += annualDivWithDrip;
        totalWithoutDrip += st.initialShares * priceY + st.cashWithoutDrip;
        totalWithDrip += st.sharesWithDrip * priceY;
      } else {
        totalWithoutDrip += st.initialShares * priceY;
        totalWithDrip += st.sharesWithDrip * priceY;
      }

      totalShares += st.sharesWithDrip;
    }

    yearlyRows.push({
      year: y,
      withoutDripValue: Number(totalWithoutDrip.toFixed(2)),
      withDripValue: Number(totalWithDrip.toFixed(2)),
      annualDividendWithDrip: Number(totalAnnualDivWithDrip.toFixed(2)),
      totalShares: Number(totalShares.toFixed(4)),
      totalContributed: initialPortfolioValue,
    });
  }

  const finalPriceMultiplier = Math.pow(1 + priceGrowth, safeYears);
  const holdings: PortfolioDripHoldingResult[] = states
    .map((st) => {
      const finalPrice = Math.max(0.01, st.safePrice * finalPriceMultiplier);
      const finalValueWithoutDrip = Number(
        (st.initialShares * finalPrice + st.cashWithoutDrip).toFixed(2),
      );
      const finalValueWithDrip = Number((st.sharesWithDrip * finalPrice).toFixed(2));
      const dripCompoundBonusDisplay = Number(
        Math.max(0, finalValueWithDrip - finalValueWithoutDrip).toFixed(2),
      );
      const dripCompoundBonusPercent =
        finalValueWithoutDrip > 0
          ? Number(((dripCompoundBonusDisplay / finalValueWithoutDrip) * 100).toFixed(2))
          : 0;
      const addedSharesFromDrip = Number(
        Math.max(0, st.sharesWithDrip - st.initialShares).toFixed(4),
      );
      const effectiveYieldPercent =
        st.safePrice > 0
          ? Number((((st.dps0Display * st.netFactor) / st.safePrice) * 100).toFixed(2))
          : 0;

      return {
        ticker: st.ticker,
        companyName: st.companyName,
        paysDividend: st.paysDividend,
        currentPriceDisplay: Number(st.safePrice.toFixed(2)),
        initialShares: Number(st.initialShares.toFixed(4)),
        finalSharesWithDrip: Number(st.sharesWithDrip.toFixed(4)),
        addedSharesFromDrip,
        payoutsPerYear: st.payoutsPerYear,
        effectiveYieldPercent,
        initialValueDisplay: Number(st.initialValueDisplay.toFixed(2)),
        finalValueWithoutDrip,
        finalValueWithDrip,
        dripCompoundBonusDisplay,
        dripCompoundBonusPercent,
        initialAnnualDividendDisplay: Number(st.initialAnnualDividendDisplay.toFixed(2)),
        finalAnnualDividendWithDripDisplay: Number(st.lastAnnualDivWithDrip.toFixed(2)),
      };
    })
    .sort(
      (a, b) =>
        b.dripCompoundBonusDisplay - a.dripCompoundBonusDisplay ||
        b.finalValueWithDrip - a.finalValueWithDrip,
    );

  const lastRow = yearlyRows[yearlyRows.length - 1];
  const finalWithoutDripValue = lastRow ? lastRow.withoutDripValue : initialPortfolioValue;
  const finalWithDripValue = lastRow ? lastRow.withDripValue : initialPortfolioValue;
  const dripCompoundBonusValue = Number(
    Math.max(0, finalWithDripValue - finalWithoutDripValue).toFixed(2),
  );
  const dripCompoundBonusPercent =
    finalWithoutDripValue > 0
      ? Number(((dripCompoundBonusValue / finalWithoutDripValue) * 100).toFixed(2))
      : 0;

  const payingHoldingsCount = holdings.filter((h) => h.paysDividend).length;

  return {
    years: safeYears,
    includeTaxesAndFees,
    annualPriceGrowthPercent,
    annualDividendGrowthPercent,
    initialPortfolioValue,
    finalWithoutDripValue,
    finalWithDripValue,
    dripCompoundBonusValue,
    dripCompoundBonusPercent,
    initialAnnualDividend,
    finalAnnualDividendWithDrip: lastRow ? lastRow.annualDividendWithDrip : initialAnnualDividend,
    payingHoldingsCount,
    nonPayingHoldingsCount: holdings.length - payingHoldingsCount,
    yearlyRows,
    holdings,
  };
}


