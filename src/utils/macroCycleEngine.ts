/**
 * Motorul macroeconomic InvestMind (funcții pure, deterministe și testabile):
 * 1. Clasificarea transparentă pe reguli a stării ciclului economic
 *    (Expansiune / Încetinire / Recesiune / Recuperare) + 3 semnale separate
 *    (risc recesiune, presiune inflaționistă, condiții financiare).
 * 2. Analiza expunerii portofoliului curent la regimul macro (sectoare ciclice vs. defensive,
 *    sensibilitate la dobânzi, reziliență la inflație, expunere valutară).
 * 3. Simularea scenariilor „Ce se întâmplă dacă” (Dobânzi +1%, Recesiune, Inflație ridicată)
 *    cu impact estimat pe valoare și dividende.
 *
 * IMPORTANT: Toate rezultatele sunt estimări educaționale bazate pe reguli explicite, NU predicții.
 */
import type {
  CompanyProfile,
  CurrencyCode,
  EconomicCycleAssessment,
  EconomicCyclePhase,
  MacroCycleRuleCheck,
  MacroIndicator,
  MacroScenarioId,
  MacroScenarioImpactLine,
  MacroScenarioOutcome,
  MacroSignalAssessment,
  PortfolioMacroExposureAssessment,
  PortfolioSensitivityBucket,
  PortfolioSummary,
} from '../types/finance';
import { formatNumber, formatPercent } from './formatters';

function getVal(map: Map<string, MacroIndicator>, id: string, fallback: number): number {
  return map.get(id)?.latestValue ?? fallback;
}

function getHistoryTrendDelta(ind: MacroIndicator | undefined, lookbackPoints = 3): number {
  if (!ind || ind.history.length < lookbackPoints + 1) return 0;
  const recent = ind.history[ind.history.length - 1].value;
  const prev = ind.history[ind.history.length - 1 - lookbackPoints].value;
  return recent - prev;
}

export const CYCLE_PHASE_LABELS: Record<EconomicCyclePhase, string> = {
  expansiune: 'Expansiune',
  incetinire: 'Încetinire (Late-Cycle)',
  recesiune: 'Recesiune',
  recuperare: 'Recuperare',
};

export function evaluateEconomicCycle(indicators: MacroIndicator[]): EconomicCycleAssessment {
  const byId = new Map(indicators.map((ind) => [ind.id, ind]));

  const gdpUs = getVal(byId, 'us_gdp_yoy', 2.1);
  const pmiMfg = getVal(byId, 'pmi_manufacturing', 48.6);
  const pmiSrv = getVal(byId, 'pmi_services', 53.2);
  const pmiComposite = pmiMfg * 0.35 + pmiSrv * 0.65;

  const spread10y2y = getVal(byId, 'yield_curve_10y_2y', 0.24);
  const spreadMinRecent = Math.min(
    ...(byId.get('yield_curve_10y_2y')?.history.slice(-12).map((p) => p.value) ?? [spread10y2y]),
  );

  const unemployment = getVal(byId, 'us_unemployment', 4.3);
  const unempHist = byId.get('us_unemployment')?.history ?? [];
  const unemp12mLow =
    unempHist.length > 0
      ? Math.min(...unempHist.slice(-12).map((p) => p.value))
      : unemployment;
  const unempRiseFromLow = Number((unemployment - unemp12mLow).toFixed(2));

  const lei = getVal(byId, 'lei_leading', 99.6);
  const leiDelta3m = getHistoryTrendDelta(byId.get('lei_leading'), 3);

  const hySpread = getVal(byId, 'credit_spread_hy', 3.35);
  const vix = getVal(byId, 'vix', 16.4);
  const cpiUs = getVal(byId, 'us_cpi', 2.7);
  const coreCpiUs = getVal(byId, 'us_core_cpi', 3.1);
  const cpiRo = getVal(byId, 'ro_cpi', 4.9);
  const fedRate = getVal(byId, 'fed_rate', 4.0);
  const retailSales = getVal(byId, 'retail_sales', 2.8);
  const wageGrowth = getVal(byId, 'wage_growth', 3.85);
  const oilBrent = getVal(byId, 'oil_brent', 73.4);
  const dxy = getVal(byId, 'dxy', 105.4);

  // Reguli transparente pentru starea ciclului
  const rules: MacroCycleRuleCheck[] = [];

  // R1. Creștere PIB real SUA
  const gdpVerdict: MacroCycleRuleCheck['verdict'] =
    gdpUs >= 2.2 ? 'favorabil' : gdpUs >= 0.5 ? 'neutru' : 'avertisment';
  const gdpPoints = gdpUs >= 2.2 ? 20 : gdpUs >= 0.5 ? 5 : -30;
  rules.push({
    id: 'rule-gdp',
    ruleName: 'Creștere PIB real (SUA YoY)',
    indicatorId: 'us_gdp_yoy',
    indicatorLabel: 'PIB SUA YoY',
    observedValueText: `${formatNumber(gdpUs, 2)}%`,
    thresholdText: '≥ 2,2% expansiune · 0,5%–2,2% temperare · < 0,5% contracție',
    verdict: gdpVerdict,
    pointsImpact: gdpPoints,
    explanationRo:
      gdpUs >= 2.2
        ? 'Economia crește peste ritmul potențial de ~2%.'
        : gdpUs >= 0.5
          ? 'Creștere economică pozitivă, dar vizibil încetinită față de media ciclului.'
          : 'Activitate economică aproape de stagnare sau în contracție.',
  });

  // R2. PMI Compozit (Industrie + Servicii)
  const pmiVerdict: MacroCycleRuleCheck['verdict'] =
    pmiComposite >= 51.5 && pmiMfg >= 50
      ? 'favorabil'
      : pmiComposite >= 49.5
        ? 'neutru'
        : 'avertisment';
  const pmiPoints =
    pmiComposite >= 51.5 && pmiMfg >= 50 ? 20 : pmiComposite >= 49.5 ? 0 : -25;
  rules.push({
    id: 'rule-pmi',
    ruleName: 'Activitate PMI (Industrial & Servicii)',
    indicatorId: 'pmi_manufacturing',
    indicatorLabel: 'PMI Compozit (35% Ind. / 65% Serv.)',
    observedValueText: `${formatNumber(pmiComposite, 1)} pct (Ind. ${formatNumber(pmiMfg, 1)} / Serv. ${formatNumber(pmiSrv, 1)})`,
    thresholdText: 'Ambele ≥ 50 expansiune · Mix <50/+50 încetinire · Compozit < 49,5 contracție',
    verdict: pmiVerdict,
    pointsImpact: pmiPoints,
    explanationRo:
      pmiMfg < 50 && pmiSrv >= 50
        ? 'Serviciile susțin economia, dar industria sub 50 indică pierdere de avânt.'
        : pmiComposite >= 51.5
          ? 'Atât industria cât și serviciile arată comenzi noi în creștere.'
          : 'Contracție sincronizată a comenzilor în economie.',
  });

  // R3. Curba randamentelor 10Y - 2Y
  const curveVerdict: MacroCycleRuleCheck['verdict'] =
    spread10y2y >= 0.5 ? 'favorabil' : spread10y2y >= 0 ? 'neutru' : 'avertisment';
  const curvePoints = spread10y2y >= 0.5 ? 15 : spread10y2y >= 0 ? -5 : -20;
  rules.push({
    id: 'rule-yield-curve',
    ruleName: 'Curba randamentelor SUA (Spread 10Y–2Y)',
    indicatorId: 'yield_curve_10y_2y',
    indicatorLabel: 'Spread 10Y–2Y',
    observedValueText: `${spread10y2y >= 0 ? '+' : ''}${formatNumber(spread10y2y, 2)}% (minim 12L: ${formatNumber(spreadMinRecent, 2)}%)`,
    thresholdText: '> +0,50% normală · 0%..+0,50% plată · < 0% inversată',
    verdict: curveVerdict,
    pointsImpact: curvePoints,
    explanationRo:
      spread10y2y < 0
        ? 'Curba este inversată — semnal clasic de politică monetară restrictivă și prudență.'
        : spreadMinRecent < 0
          ? 'Curbă plată ieșită recent din inversiune — zonă tipică de tranziție spre încetinire sau recuperare.'
          : 'Pantă pozitivă sănătoasă între dobânzile lungi și scurte.',
  });

  // R4. Piața muncii (rata șomajului vs minim 12 luni)
  const unempVerdict: MacroCycleRuleCheck['verdict'] =
    unempRiseFromLow < 0.25 && unemployment <= 4.2
      ? 'favorabil'
      : unempRiseFromLow < 0.5
        ? 'neutru'
        : 'avertisment';
  const unempPoints = unempRiseFromLow < 0.25 ? 15 : unempRiseFromLow < 0.5 ? -5 : -25;
  rules.push({
    id: 'rule-unemployment',
    ruleName: 'Dinamica șomajului (regula Sahm simplificată)',
    indicatorId: 'us_unemployment',
    indicatorLabel: 'Șomaj SUA',
    observedValueText: `${formatNumber(unemployment, 1)}% (+${formatNumber(unempRiseFromLow, 2)} pp vs. minim 12L)`,
    thresholdText: 'Creștere < 0,25 pp stabil · 0,25–0,49 pp răcire · ≥ 0,50 pp alertă recesiune',
    verdict: unempVerdict,
    pointsImpact: unempPoints,
    explanationRo:
      unempRiseFromLow >= 0.5
        ? 'Creșterea cu peste 0,50 puncte procentuale față de minim a coincis istoric cu recesiunile.'
        : unempRiseFromLow >= 0.25
          ? 'Piața muncii se răcește gradual, fără ruptură bruscă.'
          : 'Ocupare solidă a forței de muncă.',
  });

  // R5. Indicatori avansați LEI
  const leiVerdict: MacroCycleRuleCheck['verdict'] =
    lei >= 100 && leiDelta3m >= 0 ? 'favorabil' : lei >= 99.2 ? 'neutru' : 'avertisment';
  const leiPoints = lei >= 100 && leiDelta3m >= 0 ? 15 : lei >= 99.2 ? -5 : -15;
  rules.push({
    id: 'rule-lei',
    ruleName: 'Indicatori economici avansați (LEI / CLI)',
    indicatorId: 'lei_leading',
    indicatorLabel: 'CLI / LEI',
    observedValueText: `${formatNumber(lei, 2)} pct (Δ 3L: ${leiDelta3m >= 0 ? '+' : ''}${formatNumber(leiDelta3m, 2)})`,
    thresholdText: '≥ 100,0 și în urcare = expansiune/recuperare · < 100 = moderație',
    verdict: leiVerdict,
    pointsImpact: leiPoints,
    explanationRo:
      lei >= 100
        ? 'Indicatorii avansați susțin accelerarea activității pe următoarele 6–9 luni.'
        : 'Indicatorii avansați sub 100 sugerează un ritm economic moderat în lunile următoare.',
  });

  // R6. Spread-uri de credit High Yield & VIX
  const creditVerdict: MacroCycleRuleCheck['verdict'] =
    hySpread <= 3.6 && vix <= 20
      ? 'favorabil'
      : hySpread <= 4.8 && vix <= 26
        ? 'neutru'
        : 'avertisment';
  const creditPoints =
    hySpread <= 3.6 && vix <= 20 ? 15 : hySpread <= 4.8 && vix <= 26 ? 0 : -20;
  rules.push({
    id: 'rule-credit-vix',
    ruleName: 'Stres financiar (Spread Credit HY & VIX)',
    indicatorId: 'credit_spread_hy',
    indicatorLabel: 'HY OAS & VIX',
    observedValueText: `HY ${formatNumber(hySpread, 2)}% · VIX ${formatNumber(vix, 1)}`,
    thresholdText: 'HY ≤ 3,6% și VIX ≤ 20 calm · HY > 4,8% sau VIX > 26 stres',
    verdict: creditVerdict,
    pointsImpact: creditPoints,
    explanationRo:
      creditVerdict === 'favorabil'
        ? 'Piața de credit nu arată stres sistemic; firmele își pot refinanța datoriile fără panică.'
        : 'Creșterea primelor de risc arată prudență crescută în rândul creditorilor.',
  });

  // R7. Consum & Vânzări cu amănuntul
  const retailVerdict: MacroCycleRuleCheck['verdict'] =
    retailSales >= 2.5 ? 'favorabil' : retailSales >= 0.5 ? 'neutru' : 'avertisment';
  const retailPoints = retailSales >= 2.5 ? 10 : retailSales >= 0.5 ? 0 : -15;
  rules.push({
    id: 'rule-retail',
    ruleName: 'Consum intern (Vânzări cu amănuntul YoY)',
    indicatorId: 'retail_sales',
    indicatorLabel: 'Vânzări amănunt YoY',
    observedValueText: `${formatNumber(retailSales, 2)}%`,
    thresholdText: '≥ 2,5% rezilient · 0,5–2,5% prudent · < 0,5% contracție',
    verdict: retailVerdict,
    pointsImpact: retailPoints,
    explanationRo:
      retailSales >= 2.5
        ? 'Consumatorii continuă să cheltuiască în termeni nominali, amortizând încetinirea industrială.'
        : 'Consumul încetinește sub presiunea dobânzilor și a prețurilor cumulate.',
  });

  const compositeScore = Math.max(
    -100,
    Math.min(100, rules.reduce((acc, r) => acc + r.pointsImpact, 0)),
  );

  // Clasificare transparentă pe cele 4 faze
  let phase: EconomicCyclePhase;
  let summaryRo: string;

  const isRecessionCondition =
    gdpUs <= 0 ||
    (pmiComposite < 48.5 && unempRiseFromLow >= 0.45) ||
    compositeScore <= -30;

  const isRecoveryCondition =
    !isRecessionCondition &&
    gdpUs > 0 &&
    gdpUs < 2.2 &&
    leiDelta3m > 0.15 &&
    pmiMfg >= 49.5 &&
    spread10y2y >= 0.35;

  const isExpansionCondition =
    !isRecessionCondition &&
    compositeScore >= 35 &&
    gdpUs >= 2.0 &&
    pmiMfg >= 50 &&
    lei >= 99.8;

  if (isRecessionCondition) {
    phase = 'recesiune';
    summaryRo =
      'Regulile indică un regim de contracție / recesiune: activitate economică slăbită, presiune pe piața muncii sau stres ridicat pe credit.';
  } else if (isRecoveryCondition) {
    phase = 'recuperare';
    summaryRo =
      'Regulile indică fază de recuperare: indicatorii avansați și curba randamentelor se îmbunătățesc din minime, iar activitatea accelerează treptat.';
  } else if (isExpansionCondition) {
    phase = 'expansiune';
    summaryRo =
      'Regulile indică expansiune economică: PIB robust, industrie și servicii peste pragul de 50 și condiții de credit calme.';
  } else {
    phase = 'incetinire';
    summaryRo =
      'Regulile indică fază de încetinire (late-cycle): economia continuă să crească modest datorită serviciilor și consumului, dar industria (PMI < 50), indicatorii avansați (< 100) și dobânzile încă restrictive temperează ritmul.';
  }

  // 3 Semnale separate
  // Semnal 1: Risc de recesiune
  let recScore = 20;
  if (spread10y2y < 0) recScore += 25;
  else if (spreadMinRecent < 0 && spread10y2y < 0.4) recScore += 15;
  if (pmiMfg < 50) recScore += 12;
  if (pmiSrv < 50) recScore += 22;
  if (unempRiseFromLow >= 0.5) recScore += 25;
  else if (unempRiseFromLow >= 0.25) recScore += 10;
  if (lei < 99.8) recScore += 10;
  if (hySpread > 4.5) recScore += 18;
  if (gdpUs <= 0.5) recScore += 22;
  recScore = Math.min(100, Math.max(0, recScore));

  const recessionSignal: MacroSignalAssessment = {
    id: 'recession_risk',
    title: 'Risc de recesiune (12 luni)',
    levelLabel: recScore >= 65 ? 'Ridicat' : recScore >= 38 ? 'Moderat' : 'Scăzut',
    severity: recScore >= 65 ? 'ridicat' : recScore >= 38 ? 'moderat' : 'scazut',
    score: recScore,
    summaryRo:
      recScore >= 65
        ? 'Mai mulți indicatori de avertizare (șomaj, PMI, credit sau PIB) sunt simultan în zona de alertă.'
        : recScore >= 38
          ? 'Semnale mixte: industria sub 50 și ieșirea recentă din inversiunea curbei cer prudență, dar serviciile și consumul mențin creșterea.'
          : 'Risc redus pe termen scurt; piața muncii și consumul rămân solide.',
    drivers: [
      `Spread 10Y–2Y: ${spread10y2y >= 0 ? '+' : ''}${formatNumber(spread10y2y, 2)}% (minim 12L: ${formatNumber(spreadMinRecent, 2)}%)`,
      `PMI Industrial ${formatNumber(pmiMfg, 1)} vs. Servicii ${formatNumber(pmiSrv, 1)}`,
      `Șomaj SUA ${formatNumber(unemployment, 1)}% (+${formatNumber(unempRiseFromLow, 2)} pp vs. minim 12L)`,
    ],
  };

  // Semnal 2: Presiune inflaționistă
  let infScore = 25;
  if (cpiUs > 3.5) infScore += 25;
  else if (cpiUs > 2.4) infScore += 12;
  if (coreCpiUs > 3.5) infScore += 20;
  else if (coreCpiUs > 2.8) infScore += 12;
  if (cpiRo > 5.5) infScore += 18;
  else if (cpiRo > 4.0) infScore += 10;
  if (wageGrowth > 4.2) infScore += 10;
  if (oilBrent > 85) infScore += 12;
  infScore = Math.min(100, Math.max(0, infScore));

  const inflationSignal: MacroSignalAssessment = {
    id: 'inflation_pressure',
    title: 'Presiune inflaționistă',
    levelLabel: infScore >= 65 ? 'Ridicată' : infScore >= 40 ? 'Moderată' : 'Țintită / Scăzută',
    severity: infScore >= 65 ? 'ridicat' : infScore >= 40 ? 'moderat' : 'scazut',
    score: infScore,
    summaryRo:
      infScore >= 65
        ? 'Inflația de bază și IPC local rămân semnificativ peste țintă, limitând tăierile de dobândă.'
        : infScore >= 40
          ? 'Dezinflația a încetinit ușor peste ținta de 2% (mai ales în servicii și în România ~4,9%), dar petrolul calm ajută.'
          : 'Prețurile cresc aproape de ținta băncilor centrale (~2%).',
    drivers: [
      `CPI SUA ${formatNumber(cpiUs, 2)}% · Core CPI ${formatNumber(coreCpiUs, 2)}%`,
      `IPC România ${formatNumber(cpiRo, 2)}% · Salarii SUA +${formatNumber(wageGrowth, 2)}%`,
      `Petrol Brent ${formatNumber(oilBrent, 1)} USD/baril`,
    ],
  };

  // Semnal 3: Condiții financiare
  const realFedRate = fedRate - cpiUs;
  let finScore = 30;
  if (realFedRate >= 1.5) finScore += 22;
  else if (realFedRate >= 0.8) finScore += 12;
  if (dxy >= 105) finScore += 14;
  if (vix >= 22) finScore += 15;
  else if (vix >= 18) finScore += 6;
  if (hySpread >= 4.2) finScore += 20;
  else if (hySpread >= 3.3) finScore += 8;
  finScore = Math.min(100, Math.max(0, finScore));

  const financialSignal: MacroSignalAssessment = {
    id: 'financial_conditions',
    title: 'Condiții financiare',
    levelLabel: finScore >= 65 ? 'Restrictive' : finScore >= 40 ? 'Moderat-restrictive' : 'Relaxate',
    severity: finScore >= 65 ? 'ridicat' : finScore >= 40 ? 'moderat' : 'scazut',
    score: finScore,
    summaryRo:
      finScore >= 65
        ? 'Dobânzile reale ridicate, dolarul puternic și spread-urile de credit pun presiune pe companiile îndatorate.'
        : finScore >= 40
          ? 'Dobânda reală pozitivă a Fed și dolarul ferm (~105) temperează lichiditatea, dar VIX și creditul HY nu indică panică.'
          : 'Lichiditate confortabilă și cost accesibil al capitalului.',
    drivers: [
      `Dobândă reală Fed: +${formatNumber(realFedRate, 2)}% (Fed ${formatNumber(fedRate, 2)}% - CPI ${formatNumber(cpiUs, 2)}%)`,
      `Spread HY ${formatNumber(hySpread, 2)}% · VIX ${formatNumber(vix, 1)}`,
      `Indicele Dolarului DXY: ${formatNumber(dxy, 1)}`,
    ],
  };

  const confidenceLabel =
    Math.abs(compositeScore) >= 45 ? 'Semnal clar al regulilor' : 'Semnal mixt / de tranziție';

  return {
    phase,
    phaseLabel: CYCLE_PHASE_LABELS[phase],
    compositeScore,
    confidenceLabel,
    summaryRo,
    methodologyNote:
      'Estimare educativă bazată strict pe 7 reguli transparente din seriile macro curente (PIB, PMI, Curbă 10Y–2Y, Șomaj, LEI, Credit/VIX, Consum). NU reprezintă o predicție bursieră sau consultanță financiară.',
    rules,
    signals: [recessionSignal, inflationSignal, financialSignal],
  };
}

const DEFENSIVE_SECTORS = new Set([
  'Sănătate',
  'Bunuri de consum',
  'Utilități',
  'Energie și Utilități',
]);

function isDefensiveSector(sector: string): boolean {
  return DEFENSIVE_SECTORS.has(sector) || sector === 'Imobiliare (REIT)';
}

function isInflationResilient(sector: string, company?: CompanyProfile): boolean {
  if (
    sector === 'Bunuri de consum' ||
    sector === 'Energie' ||
    sector === 'Energie și Utilități' ||
    sector === 'Utilități' ||
    sector === 'Imobiliare (REIT)'
  ) {
    return true;
  }
  const margin = company?.fundamentals.netMargin;
  return typeof margin === 'number' && margin >= 18;
}

export function assessPortfolioMacroExposure(
  portfolio: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  indicators: MacroIndicator[],
): PortfolioMacroExposureAssessment {
  if (portfolio.positions.length === 0 || portfolio.totalValue <= 0) {
    return {
      hasPositions: false,
      cyclicalPercent: 0,
      defensivePercent: 0,
      rateSensitivePercent: 0,
      inflationProtectedPercent: 0,
      currencySplit: [],
      overallSummaryRo:
        'Adaugă cel puțin o poziție în portofoliu pentru a calcula sensibilitatea la sectoare, dobânzi, inflație și curs valutar.',
      buckets: [],
    };
  }

  const byId = new Map(indicators.map((i) => [i.id, i]));
  const eurRon = getVal(byId, 'fx_eur_ron', 5.02);
  const usdRon = getVal(byId, 'fx_usd_ron', 4.65);

  let cyclicalPercent = 0;
  let defensivePercent = 0;
  let rateSensitivePercent = 0;
  let inflationProtectedPercent = 0;

  const cyclicalTickers: string[] = [];
  const defensiveTickers: string[] = [];
  const rateSensitiveTickers: string[] = [];
  const inflationProtectedTickers: string[] = [];

  const currencyTotals: Record<CurrencyCode, number> = { USD: 0, EUR: 0, RON: 0 };

  for (const pos of portfolio.positions) {
    const comp = companiesByTicker[pos.ticker];
    const w = pos.weightPercent;

    currencyTotals[pos.nativeCurrency] = (currencyTotals[pos.nativeCurrency] ?? 0) + w;

    if (isDefensiveSector(pos.sector)) {
      defensivePercent += w;
      defensiveTickers.push(`${pos.ticker} (${formatNumber(w, 1)}%)`);
    } else {
      cyclicalPercent += w;
      cyclicalTickers.push(`${pos.ticker} (${formatNumber(w, 1)}%)`);
    }

    const pe = comp?.fundamentals.pe;
    const debt = comp?.fundamentals.debtToEquity;
    const isRateSensitive =
      pos.sector === 'Imobiliare (REIT)' ||
      pos.sector === 'Utilități' ||
      pos.sector === 'Energie și Utilități' ||
      (typeof pe === 'number' && pe >= 28) ||
      (typeof debt === 'number' && debt >= 1.5);

    if (isRateSensitive) {
      rateSensitivePercent += w;
      rateSensitiveTickers.push(pos.ticker);
    }

    if (isInflationResilient(pos.sector, comp)) {
      inflationProtectedPercent += w;
      inflationProtectedTickers.push(pos.ticker);
    }
  }

  const currencySplit = (Object.entries(currencyTotals) as Array<[CurrencyCode, number]>)
    .filter(([, pct]) => pct > 0.05)
    .sort((a, b) => b[1] - a[1])
    .map(([currency, percent]) => ({ currency, percent: Number(percent.toFixed(1)) }));

  const foreignFxPercent = currencySplit
    .filter((c) => c.currency !== portfolio.displayCurrency)
    .reduce((acc, c) => acc + c.percent, 0);

  const cyclicalLevel: PortfolioSensitivityBucket['exposureLevel'] =
    cyclicalPercent >= 65 ? 'Ridicată' : cyclicalPercent >= 45 ? 'Moderată' : 'Scăzută';
  const rateLevel: PortfolioSensitivityBucket['exposureLevel'] =
    rateSensitivePercent >= 55 ? 'Ridicată' : rateSensitivePercent >= 30 ? 'Moderată' : 'Scăzută';
  const inflLevel: PortfolioSensitivityBucket['exposureLevel'] =
    inflationProtectedPercent >= 55 ? 'Scăzută' : inflationProtectedPercent >= 35 ? 'Moderată' : 'Ridicată';
  const fxLevel: PortfolioSensitivityBucket['exposureLevel'] =
    foreignFxPercent >= 60 ? 'Ridicată' : foreignFxPercent >= 25 ? 'Moderată' : 'Scăzută';

  const buckets: PortfolioSensitivityBucket[] = [
    {
      id: 'cyclical_vs_defensive',
      title: 'Sectoare ciclice vs. defensive',
      exposureLevel: cyclicalLevel,
      primaryMetricText: `${formatNumber(cyclicalPercent, 1)}% ciclice · ${formatNumber(defensivePercent, 1)}% defensive`,
      summaryRo:
        cyclicalPercent >= 60
          ? 'Portofoliul este orientat spre sectoare ciclice/creștere: performează bine în expansiune, dar are volatilitate mai mare dacă economia încetinește.'
          : 'Echilibru bun între creștere ciclică și amortizoare defensive (Sănătate, Bunuri de consum, REIT/Utilități).',
      affectedTickers: cyclicalTickers.slice(0, 4),
      details: [
        { label: 'Ciclice / Creștere', valueText: `${formatNumber(cyclicalPercent, 1)}%` },
        { label: 'Defensive / Venit', valueText: `${formatNumber(defensivePercent, 1)}%` },
      ],
    },
    {
      id: 'interest_rates',
      title: 'Sensibilitate la dobânzi',
      exposureLevel: rateLevel,
      primaryMetricText: `${formatNumber(rateSensitivePercent, 1)}% din portofoliu sensibil`,
      summaryRo:
        rateSensitivePercent >= 45
          ? 'O pondere semnificativă este sensibilă la dobânzi (companii cu P/E > 28x, datorii ridicate sau REIT-uri); băncile din portofoliu pot amortiza parțial.'
          : 'Expunere moderată la creșterea dobânzilor.',
      affectedTickers: rateSensitiveTickers,
      details: [
        { label: 'Poziții sensibile la dobânzi', valueText: `${rateSensitiveTickers.length} companii` },
        { label: 'Pondere expusă', valueText: `${formatNumber(rateSensitivePercent, 1)}%` },
      ],
    },
    {
      id: 'inflation',
      title: 'Reziliență la inflație',
      exposureLevel: inflLevel,
      primaryMetricText: `${formatNumber(inflationProtectedPercent, 1)}% cu putere de preț`,
      summaryRo:
        inflationProtectedPercent >= 50
          ? 'Majoritatea portofoliului are marje nete mari (>18%) sau active reale/consum esențial care pot transfera scumpirile.'
          : 'Sub jumătate din portofoliu are protecție naturală puternică la inflație persistentă.',
      affectedTickers: inflationProtectedTickers,
      details: [
        { label: 'Putere de preț / active reale', valueText: `${formatNumber(inflationProtectedPercent, 1)}%` },
        { label: 'IPC România / CPI SUA', valueText: `${formatNumber(getVal(byId, 'ro_cpi', 4.9), 1)}% / ${formatNumber(getVal(byId, 'us_cpi', 2.7), 1)}%` },
      ],
    },
    {
      id: 'fx_currency',
      title: 'Expunere la curs valutar',
      exposureLevel: fxLevel,
      primaryMetricText: currencySplit.map((c) => `${c.currency} ${formatNumber(c.percent, 0)}%`).join(' · '),
      summaryRo:
        foreignFxPercent >= 25
          ? `${formatNumber(foreignFxPercent, 1)}% din portofoliu este în alte valute decât ${portfolio.displayCurrency}. Cursurile BNR curente (${formatNumber(usdRon, 2)} USD/RON, ${formatNumber(eurRon, 2)} EUR/RON) influențează direct valoarea raportată.`
          : `Portofoliul este concentrat predominant în moneda de afișare (${portfolio.displayCurrency}).`,
      affectedTickers: currencySplit.map((c) => `${c.currency}: ${formatNumber(c.percent, 1)}%`),
      details: [
        { label: 'Expunere FX externă', valueText: `${formatNumber(foreignFxPercent, 1)}%` },
        { label: 'BNR USD/RON · EUR/RON', valueText: `${formatNumber(usdRon, 2)} · ${formatNumber(eurRon, 2)}` },
      ],
    },
  ];

  const overallSummaryRo = `Portofoliul tău are ${formatNumber(cyclicalPercent, 1)}% expunere ciclică și ${formatNumber(defensivePercent, 1)}% defensivă; ${formatNumber(rateSensitivePercent, 1)}% este sensibilă la dobânzi, iar ${formatNumber(inflationProtectedPercent, 1)}% are capacitate ridicată de protecție la inflație.`;

  return {
    hasPositions: true,
    cyclicalPercent: Number(cyclicalPercent.toFixed(1)),
    defensivePercent: Number(defensivePercent.toFixed(1)),
    rateSensitivePercent: Number(rateSensitivePercent.toFixed(1)),
    inflationProtectedPercent: Number(inflationProtectedPercent.toFixed(1)),
    currencySplit,
    overallSummaryRo,
    buckets,
  };
}

export function simulateMacroScenarios(
  portfolio: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  indicators: MacroIndicator[],
): MacroScenarioOutcome[] {
  const byId = new Map(indicators.map((i) => [i.id, i]));
  const cpiRo = getVal(byId, 'ro_cpi', 4.9);
  const cpiUs = getVal(byId, 'us_cpi', 2.7);

  const scenariosConfig: Array<{
    id: MacroScenarioId;
    title: string;
    subtitle: string;
    explanationRo: string;
    computePositionImpact: (
      sector: string,
      comp: CompanyProfile | undefined,
    ) => { valDeltaPct: number; divDeltaPct: number; reasonRo: string };
  }> = [
    {
      id: 'rates_plus_100bps',
      title: 'Dobânzi +1% (+100 bps)',
      subtitle: 'Băncile centrale și randamentele pe 10 ani urcă cu 1 punct procentual',
      explanationRo:
        'Creșterea dobânzilor comprimă multiplii companiilor de creștere (Tech) și scumpește refinanțarea pentru REIT-uri/datorii mari, dar poate sprijini temporar veniturile din dobânzi ale băncilor.',
      computePositionImpact: (sector, comp) => {
        const pe = comp?.fundamentals.pe ?? 20;
        const debt = comp?.fundamentals.debtToEquity ?? 0.5;
        if (sector === 'Servicii financiare') {
          return {
            valDeltaPct: 3.5,
            divDeltaPct: 2.0,
            reasonRo: 'Marjele nete de dobândă ale băncilor tind să crească ușor (cu risc de provizioane dacă economia frânează).',
          };
        }
        if (sector === 'Imobiliare (REIT)' || sector === 'Utilități' || sector === 'Energie și Utilități') {
          return {
            valDeltaPct: -8.5,
            divDeltaPct: -1.5,
            reasonRo: 'Obligațiunile devin mai atractive comparativ și costul datoriei crește la refinanțare.',
          };
        }
        if (sector === 'Tehnologie' || pe >= 28) {
          const extra = pe >= 35 ? -2.0 : 0;
          return {
            valDeltaPct: -7.5 + extra,
            divDeltaPct: 0,
            reasonRo: 'Evaluarea (P/E ridicat) este sensibilă la rata de actualizare pe 10 ani.',
          };
        }
        if (debt >= 1.5) {
          return {
            valDeltaPct: -5.5,
            divDeltaPct: -2.0,
            reasonRo: 'Grad de îndatorare ridicat — cost mai mare cu dobânzile viitoare.',
          };
        }
        return {
          valDeltaPct: -3.0,
          divDeltaPct: 0,
          reasonRo: 'Impact moderat datorită bilanțului echilibrat și cererii defensive.',
        };
      },
    },
    {
      id: 'recession',
      title: 'Recesiune economică',
      subtitle: 'PIB negativ 2 trimestre, șomaj în creștere, compresie de profituri și multipli',
      explanationRo:
        'Într-o recesiune, sectoarele ciclice și băncile (provizioane pentru credite) scad mai abrupt decât companiile defensive (Sănătate, Bunuri de consum esențiale), iar dividendele cu payout mare devin vulnerabile.',
      computePositionImpact: (sector, comp) => {
        const payout = comp?.dividend.payoutRatio ?? 0;
        if (sector === 'Sănătate' || sector === 'Bunuri de consum') {
          return {
            valDeltaPct: -8.0,
            divDeltaPct: payout > 75 ? -3.0 : 0,
            reasonRo: 'Cerere neelastică pentru medicamente/alimente; scădere mai mică decât media pieței.',
          };
        }
        if (sector === 'Utilități' || sector === 'Energie și Utilități') {
          return {
            valDeltaPct: -10.0,
            divDeltaPct: -2.0,
            reasonRo: 'Venituri relativ stabile, dar sensibile la consumul industrial.',
          };
        }
        if (sector === 'Servicii financiare') {
          return {
            valDeltaPct: -22.0,
            divDeltaPct: -12.0,
            reasonRo: 'Creșterea creditelor neperformante și tăierea dobânzilor reduc profitabilitatea băncilor.',
          };
        }
        if (sector === 'Imobiliare (REIT)') {
          return {
            valDeltaPct: -16.0,
            divDeltaPct: -6.0,
            reasonRo: 'Presiune pe gradul de ocupare și renegocierea chiriilor comerciale.',
          };
        }
        return {
          valDeltaPct: -24.0,
          divDeltaPct: comp?.dividend.paysDividend ? -5.0 : 0,
          reasonRo: 'Cheltuielile IT/consum discreționar sunt amânate, iar multiplii P/E se comprimă.',
        };
      },
    },
    {
      id: 'high_inflation',
      title: 'Inflație ridicată (+3% peste țintă)',
      subtitle: `Inflație persistentă spre ${formatNumber(Math.max(6.5, cpiRo + 2), 1)}% RO / ${formatNumber(Math.max(5.5, cpiUs + 2.8), 1)}% SUA`,
      explanationRo:
        'Inflația ridicată erodează puterea de cumpărare a dividendelor fixe și lovește firmele fără putere de preț, în timp ce companiile cu branduri puternice și energie/active reale rezistă mai bine nominal.',
      computePositionImpact: (sector, comp) => {
        const margin = comp?.fundamentals.netMargin ?? 12;
        if (sector === 'Bunuri de consum' || sector === 'Energie' || sector === 'Energie și Utilități') {
          return {
            valDeltaPct: 1.5,
            divDeltaPct: 4.5,
            reasonRo: 'Capacitate ridicată de a transfera scumpirile în prețurile finale (protecție parțială).',
          };
        }
        if (sector === 'Imobiliare (REIT)') {
          return {
            valDeltaPct: -4.0,
            divDeltaPct: 2.5,
            reasonRo: 'Chiriile se indexează parțial cu inflația, dar dobânzile mari apasă evaluarea.',
          };
        }
        if (sector === 'Tehnologie' && margin >= 20) {
          return {
            valDeltaPct: -6.5,
            divDeltaPct: 1.5,
            reasonRo: 'Marjele mari protejează profitul operațional, dar dobânzile reactive afectează multiplii.',
          };
        }
        if (sector === 'Sănătate') {
          return {
            valDeltaPct: -2.5,
            divDeltaPct: 2.0,
            reasonRo: 'Cerere stabilă, cu presiune moderată pe costurile salariale.',
          };
        }
        return {
          valDeltaPct: -5.5,
          divDeltaPct: 0,
          reasonRo: 'Costuri operaționale mai mari și erodarea randamentului real.',
        };
      },
    },
  ];

  const totalValue = portfolio.totalValue;
  const totalDiv = portfolio.estimatedAnnualDividend;

  return scenariosConfig.map((cfg) => {
    const positionImpacts: MacroScenarioImpactLine[] = [];
    let weightedValueDeltaPct = 0;
    let totalDivDeltaCurrency = 0;

    for (const pos of portfolio.positions) {
      const comp = companiesByTicker[pos.ticker];
      const { valDeltaPct, divDeltaPct, reasonRo } = cfg.computePositionImpact(pos.sector, comp);
      weightedValueDeltaPct += (pos.weightPercent / 100) * valDeltaPct;
      totalDivDeltaCurrency += pos.estimatedAnnualDividendDisplay * (divDeltaPct / 100);

      positionImpacts.push({
        ticker: pos.ticker,
        sector: pos.sector,
        weightPercent: pos.weightPercent,
        estimatedValueDeltaPercent: Number(valDeltaPct.toFixed(1)),
        estimatedDividendDeltaPercent: Number(divDeltaPct.toFixed(1)),
        reasonRo,
      });
    }

    const estimatedPortfolioDeltaDisplay = totalValue * (weightedValueDeltaPct / 100);
    const estimatedDividendDeltaPercent =
      totalDiv > 0 ? (totalDivDeltaCurrency / totalDiv) * 100 : 0;

    return {
      id: cfg.id,
      title: cfg.title,
      subtitle: cfg.subtitle,
      estimatedPortfolioDeltaPercent: Number(weightedValueDeltaPct.toFixed(2)),
      estimatedPortfolioDeltaDisplay: Number(estimatedPortfolioDeltaDisplay.toFixed(2)),
      estimatedDividendDeltaPercent: Number(estimatedDividendDeltaPercent.toFixed(2)),
      estimatedDividendDeltaDisplay: Number(totalDivDeltaCurrency.toFixed(2)),
      realPurchasingPowerNote:
        cfg.id === 'high_inflation'
          ? `Atenție la termenii reali: la o inflație de ~6%/an, chiar și o creștere nominală de ${formatPercent(estimatedDividendDeltaPercent, 1, true)} a dividendelor poate însemna putere de cumpărare reală negativă.`
          : undefined,
      explanationRo: cfg.explanationRo,
      disclaimerRo:
        'Simulare orientativă bazată pe sensibilități istorice de sector și bilanț — NU este o predicție garantată.',
      positionImpacts,
    };
  });
}
