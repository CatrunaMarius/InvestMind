/**
 * Calcule pure și detectare de tipare comportamentale pentru Jurnalul de decizii InvestMind:
 * - Etichete și metadate pentru emoțiile din momentul tranzacției
 * - Căutare/interpolare istorică a prețului la +3, +6 și +12 luni (fără date inventate)
 * - Evaluare „Ce am crezut vs. ce a ieșit” la 3/6/12 luni
 * - Detectare automată de tipare în greșeli: vânzări din panică, FOMO, exces de încredere
 */
import type {
  BehavioralPatternInsight,
  BehavioralPatternType,
  CompanyProfile,
  CurrencyCode,
  DecisionEmotion,
  DecisionHorizonCheckpoint,
  DecisionJournalEntry,
  DecisionJournalSummary,
  DecisionReview,
  EmotionPerformanceStat,
  PricePoint,
  TimeframeKey,
  Transaction,
} from '../types/finance';
import { formatDateRo, formatMoney, formatPercent } from './formatters';
import { convertCurrency } from './portfolioCalc';

export interface EmotionMetadata {
  id: DecisionEmotion;
  label: string;
  shortLabel: string;
  descriptionRo: string;
  category: 'disciplinat' | 'neutru' | 'riscant';
}

export const DECISION_EMOTIONS: EmotionMetadata[] = [
  {
    id: 'calm_analitic',
    label: 'Calm / Analitic',
    shortLabel: 'Calm / Analitic',
    descriptionRo: 'Decizie fundamentată pe cifre și teză clară, fără impulsivitate.',
    category: 'disciplinat',
  },
  {
    id: 'incredere_ridicata',
    label: 'Încredere ridicată',
    shortLabel: 'Încredere mare',
    descriptionRo: 'Convingere foarte puternică (atenție la ținte supraoptimiste).',
    category: 'riscant',
  },
  {
    id: 'fomo',
    label: 'FOMO (teamă de a rata)',
    shortLabel: 'FOMO',
    descriptionRo: 'Intrare grăbită după creșteri recente sau entuziasm din piață.',
    category: 'riscant',
  },
  {
    id: 'panica',
    label: 'Panică / Teamă',
    shortLabel: 'Panică',
    descriptionRo: 'Reacție emoțională la scăderi accentuate sau știri negative.',
    category: 'riscant',
  },
  {
    id: 'lacomie',
    label: 'Lăcomie / Euforie',
    shortLabel: 'Lăcomie',
    descriptionRo: 'Urmărirea unui câștig rapid fără disciplină de evaluare sau risc.',
    category: 'riscant',
  },
  {
    id: 'indoiala',
    label: 'Îndoială / Ezitare',
    shortLabel: 'Îndoială',
    descriptionRo: 'Incertitudine privind teza de investiții sau orizontul de timp.',
    category: 'riscant',
  },
  {
    id: 'neutru',
    label: 'Neutru / Rebalansare',
    shortLabel: 'Neutru',
    descriptionRo: 'Execuție mecanică conform planului de alocare.',
    category: 'neutru',
  },
];

export const EMOTION_MAP: Record<DecisionEmotion, EmotionMetadata> = DECISION_EMOTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<DecisionEmotion, EmotionMetadata>,
);

/**
 * Adaugă N luni calendaristice la o dată YYYY-MM-DD (cu ajustare la sfârșitul lunii).
 */
export function addMonthsIso(isoDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  const targetMonthTotal = monthIndex + months;
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const maxDaysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDaysInMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay)).toISOString().slice(0, 10);
}

const RESOLUTION_PRIORITY: TimeframeKey[] = ['1L', '6L', '1A', '5A', 'MAX'];

/**
 * Caută sau interpolează liniar prețul istoric al companiei la o dată țintă.
 * Nu inventează date: întoarce null dacă data e în viitor sau înaintea întregului istoric disponibil.
 */
export function lookupCompanyPriceAtDate(
  company: CompanyProfile | undefined,
  targetDate: string,
  referenceDate: string,
): number | null {
  if (!company) return null;
  if (targetDate > referenceDate) return null;

  // Dacă data țintă este foarte recentă (peste ultimul punct istoric dar <= referenceDate), folosim prețul curent
  let bestSeries: PricePoint[] | null = null;
  for (const tf of RESOLUTION_PRIORITY) {
    const series = company.priceHistory?.[tf];
    if (!series || series.length === 0) continue;
    const first = series[0].date;
    if (first <= targetDate) {
      bestSeries = series;
      break;
    }
  }

  if (!bestSeries || bestSeries.length === 0) {
    // Verificăm dacă există măcar o serie MAX/5A pentru a nu inventa date înaintea istoricului
    return null;
  }

  const last = bestSeries[bestSeries.length - 1];
  if (targetDate >= last.date) {
    return Number((company.currentPrice > 0 ? company.currentPrice : last.close).toFixed(2));
  }

  for (let i = 0; i < bestSeries.length; i++) {
    const pt = bestSeries[i];
    if (pt.date === targetDate) {
      return Number(pt.close.toFixed(2));
    }
    if (pt.date > targetDate) {
      if (i === 0) return null;
      const prev = bestSeries[i - 1];
      const tPrev = new Date(`${prev.date}T00:00:00Z`).getTime();
      const tNext = new Date(`${pt.date}T00:00:00Z`).getTime();
      const tTarget = new Date(`${targetDate}T00:00:00Z`).getTime();
      if (tNext <= tPrev || Number.isNaN(tPrev) || Number.isNaN(tNext) || Number.isNaN(tTarget)) {
        return Number(prev.close.toFixed(2));
      }
      const ratio = (tTarget - tPrev) / (tNext - tPrev);
      const interpolated = prev.close + (pt.close - prev.close) * ratio;
      return Number(interpolated.toFixed(2));
    }
  }

  return Number(last.close.toFixed(2));
}

function getEffectiveDecisionReturn(
  type: Transaction['type'],
  priceReturnPercent: number,
): number {
  // Pentru BUY: creșterea prețului confirmă decizia (+priceReturn).
  // Pentru SELL: scăderea ulterioară a prețului confirmă vânzarea (-priceReturn); revenirea în sus indică oportunitate ratată.
  return type === 'BUY' ? priceReturnPercent : -priceReturnPercent;
}

function evaluateCheckpoint(
  tx: Transaction,
  tradePriceInCompCcy: number,
  targetPriceInCompCcy: number | null,
  company: CompanyProfile | undefined,
  months: 3 | 6 | 12,
  referenceDate: string,
): DecisionHorizonCheckpoint {
  const targetDate = addMonthsIso(tx.date, months);
  const reached = targetDate <= referenceDate;
  const currency: CurrencyCode = company?.currency ?? tx.currency;

  if (!reached) {
    return {
      months,
      targetDate,
      reached: false,
      actualPrice: null,
      priceReturnPercent: null,
      decisionEdgePercent: null,
      targetProgressPercent: null,
      outcomeStatus: 'in_asteptare',
      noteRo: `Se evaluează la ${formatDateRo(targetDate)}`,
    };
  }

  const actualPrice = lookupCompanyPriceAtDate(company, targetDate, referenceDate);
  if (actualPrice === null || tradePriceInCompCcy <= 0) {
    return {
      months,
      targetDate,
      reached: true,
      actualPrice: null,
      priceReturnPercent: null,
      decisionEdgePercent: null,
      targetProgressPercent: null,
      outcomeStatus: 'in_asteptare',
      noteRo: `Date istorice indisponibile pentru ${formatDateRo(targetDate)}`,
    };
  }

  const priceReturnPercent = ((actualPrice - tradePriceInCompCcy) / tradePriceInCompCcy) * 100;
  const decisionEdgePercent = getEffectiveDecisionReturn(tx.type, priceReturnPercent);

  let targetProgressPercent: number | null = null;
  let expectedMovePercent: number | null = null;
  if (targetPriceInCompCcy !== null && targetPriceInCompCcy > 0) {
    expectedMovePercent =
      ((targetPriceInCompCcy - tradePriceInCompCcy) / tradePriceInCompCcy) * 100;
    if (tx.type === 'BUY' && targetPriceInCompCcy > tradePriceInCompCcy) {
      targetProgressPercent =
        ((actualPrice - tradePriceInCompCcy) / (targetPriceInCompCcy - tradePriceInCompCcy)) * 100;
    } else if (tx.type === 'SELL' && targetPriceInCompCcy < tradePriceInCompCcy) {
      targetProgressPercent =
        ((tradePriceInCompCcy - actualPrice) / (tradePriceInCompCcy - targetPriceInCompCcy)) * 100;
    }
  }

  let outcomeStatus: DecisionHorizonCheckpoint['outcomeStatus'] = 'neutru';
  if (targetProgressPercent !== null && expectedMovePercent !== null) {
    const minProgressForHorizon = months === 3 ? 15 : months === 6 ? 25 : 45;
    if (decisionEdgePercent >= 3 && targetProgressPercent >= minProgressForHorizon) {
      outcomeStatus = 'confirmat';
    } else if (
      decisionEdgePercent <= -4 ||
      (months === 12 && Math.abs(expectedMovePercent) >= 20 && targetProgressPercent < 25)
    ) {
      outcomeStatus = 'infirmat';
    } else {
      outcomeStatus = 'neutru';
    }
  } else {
    if (decisionEdgePercent >= 4) outcomeStatus = 'confirmat';
    else if (decisionEdgePercent <= -4) outcomeStatus = 'infirmat';
    else outcomeStatus = 'neutru';
  }

  const priceStr = formatMoney(actualPrice, currency);
  const retStr = formatPercent(priceReturnPercent, 1, true);
  let noteRo = '';
  if (tx.type === 'BUY') {
    if (targetProgressPercent !== null && targetPriceInCompCcy !== null) {
      if (targetProgressPercent >= 0) {
        noteRo = `Preț ${priceStr} (${retStr}) · ${Math.round(targetProgressPercent)}% spre ținta de ${formatMoney(targetPriceInCompCcy, currency)}`;
      } else {
        noteRo = `Preț ${priceStr} (${retStr}) · sub intrare (țintă ${formatMoney(targetPriceInCompCcy, currency)})`;
      }
    } else {
      noteRo = `Preț ${priceStr} (${retStr} față de intrare)`;
    }
  } else {
    if (priceReturnPercent > 3) {
      noteRo = `Prețul a urcat ${retStr} la ${priceStr} după vânzare`;
    } else if (priceReturnPercent < -3) {
      noteRo = `Prețul a coborât ${retStr} la ${priceStr} — scădere evitată`;
    } else {
      noteRo = `Preț aproape neschimbat (${priceStr}, ${retStr})`;
    }
  }

  return {
    months,
    targetDate,
    reached: true,
    actualPrice,
    priceReturnPercent,
    decisionEdgePercent,
    targetProgressPercent,
    outcomeStatus,
    noteRo,
  };
}

function getLatestRealizedCheckpoint(
  checkpoints: DecisionHorizonCheckpoint[],
): DecisionHorizonCheckpoint | null {
  for (let i = checkpoints.length - 1; i >= 0; i--) {
    const cp = checkpoints[i];
    if (cp.reached && cp.actualPrice !== null && cp.priceReturnPercent !== null) {
      return cp;
    }
  }
  return null;
}

function getAveragePriorBuyPrice(
  tx: Transaction,
  allTransactions: Transaction[],
  compCurrency: CurrencyCode,
): number | null {
  const priorBuys = allTransactions.filter(
    (other) =>
      other.id !== tx.id &&
      other.ticker === tx.ticker &&
      other.type === 'BUY' &&
      other.date <= tx.date &&
      other.quantity > 0,
  );
  if (priorBuys.length === 0) return null;
  let totalCost = 0;
  let totalQty = 0;
  for (const b of priorBuys) {
    const priceInComp = convertCurrency(b.price, b.currency, compCurrency);
    totalCost += priceInComp * b.quantity;
    totalQty += b.quantity;
  }
  return totalQty > 0 ? totalCost / totalQty : null;
}

/**
 * Evaluează fiecare tranzacție față de intrarea din jurnal și istoricul de preț la 3/6/12 luni,
 * apoi identifică tiparele recurente de erori comportamentale și statisticile per emoție.
 */
export function evaluateDecisionJournal(
  transactions: Transaction[],
  entriesByTxId: Record<string, DecisionJournalEntry>,
  companiesByTicker: Record<string, CompanyProfile>,
  options?: { asOfDate?: string },
): DecisionJournalSummary {
  const referenceDate = options?.asOfDate ?? new Date().toISOString().slice(0, 10);
  const sortedTxs = [...transactions].sort((a, b) => b.date.localeCompare(a.date));

  const panicEvidence: Array<{ ticker: string; text: string }> = [];
  const fomoEvidence: Array<{ ticker: string; text: string }> = [];
  const overconfidenceEvidence: Array<{ ticker: string; text: string }> = [];
  const disciplinedEvidence: Array<{ ticker: string; text: string }> = [];

  const reviews: DecisionReview[] = sortedTxs.map((tx) => {
    const entry = entriesByTxId[tx.id] ?? null;
    const company = companiesByTicker[tx.ticker];
    const compCurrency: CurrencyCode = company?.currency ?? tx.currency;
    const tradePriceInComp = convertCurrency(tx.price, tx.currency, compCurrency);
    const currentPrice = company ? company.currentPrice : null;

    const returnSinceTradePercent =
      currentPrice !== null && tradePriceInComp > 0
        ? ((currentPrice - tradePriceInComp) / tradePriceInComp) * 100
        : null;

    const targetPriceInComp =
      entry && entry.targetPrice !== null && entry.targetPrice > 0
        ? convertCurrency(entry.targetPrice, entry.targetCurrency, compCurrency)
        : null;

    const targetUpsideExpectedPercent =
      targetPriceInComp !== null && tradePriceInComp > 0
        ? ((targetPriceInComp - tradePriceInComp) / tradePriceInComp) * 100
        : null;

    const targetHitOrExceeded =
      targetPriceInComp !== null && currentPrice !== null
        ? tx.type === 'BUY'
          ? currentPrice >= targetPriceInComp
          : currentPrice <= targetPriceInComp
        : null;

    const checkpoints: DecisionHorizonCheckpoint[] = [3, 6, 12].map((m) =>
      evaluateCheckpoint(
        tx,
        tradePriceInComp,
        targetPriceInComp,
        company,
        m as 3 | 6 | 12,
        referenceDate,
      ),
    );

    const latestCp = getLatestRealizedCheckpoint(checkpoints);
    const latestPriceReturn = latestCp?.priceReturnPercent ?? returnSinceTradePercent;
    const latestDecisionEdge =
      latestCp?.decisionEdgePercent ??
      (returnSinceTradePercent !== null
        ? getEffectiveDecisionReturn(tx.type, returnSinceTradePercent)
        : null);

    const detectedPatterns: BehavioralPatternType[] = [];

    // 1. Detectare vânzări din panică
    const avgPriorBuy =
      tx.type === 'SELL' ? getAveragePriorBuyPrice(tx, transactions, compCurrency) : null;
    const soldAtLossVsAvg =
      avgPriorBuy !== null && avgPriorBuy > 0
        ? ((tradePriceInComp - avgPriorBuy) / avgPriorBuy) * 100 <= -5
        : false;
    const postSellRebound =
      tx.type === 'SELL' &&
      ((latestPriceReturn !== null && latestPriceReturn >= 3) ||
        checkpoints.some(
          (cp) => cp.reached && cp.priceReturnPercent !== null && cp.priceReturnPercent >= 4,
        ));

    if (
      tx.type === 'SELL' &&
      (entry?.emotion === 'panica' ||
        (entry?.emotion === 'indoiala' && postSellRebound) ||
        (soldAtLossVsAvg && postSellRebound))
    ) {
      detectedPatterns.push('panic_selling');
      const reboundNote =
        latestPriceReturn !== null
          ? `ulterior prețul a evoluat ${formatPercent(latestPriceReturn, 1, true)}`
          : 'vânzare declarată sub presiune emoțională';
      panicEvidence.push({
        ticker: tx.ticker,
        text: `${tx.ticker} (${formatDateRo(tx.date)}) vândut la ${formatMoney(tradePriceInComp, compCurrency)} — ${reboundNote}.`,
      });
    }

    // 2. Detectare FOMO (cumpărare impulsivă sau la maxime urmată de stagnare/scădere)
    const boughtNear52WHigh =
      tx.type === 'BUY' &&
      company?.week52High !== null &&
      company?.week52High !== undefined &&
      company.week52High > 0 &&
      tradePriceInComp >= company.week52High * 0.96;

    const isFomoEmotion = entry?.emotion === 'fomo' || entry?.emotion === 'lacomie';
    const weakPostBuyReturn = latestPriceReturn !== null && latestPriceReturn <= 5;
    const dropAfterHigh = boughtNear52WHigh && latestPriceReturn !== null && latestPriceReturn <= -3;

    if (tx.type === 'BUY' && (isFomoEmotion || dropAfterHigh)) {
      detectedPatterns.push('fomo_chasing');
      const perfText =
        latestPriceReturn !== null
          ? `randament ulterior ${formatPercent(latestPriceReturn, 1, true)}`
          : 'intrare marcată FOMO/euforie';
      const detail =
        isFomoEmotion && weakPostBuyReturn
          ? `cumpărat emoțional la ${formatMoney(tradePriceInComp, compCurrency)} (${perfText})`
          : dropAfterHigh
            ? `cumpărat aproape de maximul 52S (${perfText})`
            : `intrat pe fond de ${EMOTION_MAP[entry!.emotion].shortLabel} la ${formatMoney(tradePriceInComp, compCurrency)} (${perfText})`;
      fomoEvidence.push({
        ticker: tx.ticker,
        text: `${tx.ticker} (${formatDateRo(tx.date)}): ${detail}.`,
      });
    }

    // 3. Detectare exces de încredere (ținte agresive ratate sau omiterea riscurilor)
    const cp6Or12 = checkpoints[2].reached && checkpoints[2].actualPrice !== null
      ? checkpoints[2]
      : checkpoints[1].reached && checkpoints[1].actualPrice !== null
        ? checkpoints[1]
        : null;

    const ambitiousUpsideMissed =
      targetUpsideExpectedPercent !== null &&
      targetUpsideExpectedPercent >= 35 &&
      cp6Or12 !== null &&
      cp6Or12.targetProgressPercent !== null &&
      cp6Or12.targetProgressPercent < 55;

    const overconfidentPoorOutcome =
      entry?.emotion === 'incredere_ridicata' &&
      ((latestDecisionEdge !== null && latestDecisionEdge < 0) ||
        ambitiousUpsideMissed ||
        entry.risks.trim().length < 5);

    if (overconfidentPoorOutcome || (ambitiousUpsideMissed && tx.type === 'BUY')) {
      detectedPatterns.push('overconfidence');
      const reasonDetail = ambitiousUpsideMissed
        ? `țintă agresivă ${formatPercent(targetUpsideExpectedPercent ?? 0, 0, true)}, realizat doar ${Math.max(0, Math.round(cp6Or12?.targetProgressPercent ?? 0))}% după ${cp6Or12?.months} luni`
        : entry?.risks.trim().length === 0
          ? 'încredere ridicată fără riscuri notate'
          : `încredere ridicată urmată de ${formatPercent(latestDecisionEdge ?? 0, 1, true)}`;
      overconfidenceEvidence.push({
        ticker: tx.ticker,
        text: `${tx.ticker} (${formatDateRo(tx.date)}): ${reasonDetail}.`,
      });
    }

    // 4. Disciplină analitică confirmată
    if (
      entry?.emotion === 'calm_analitic' &&
      entry.risks.trim().length >= 5 &&
      latestDecisionEdge !== null &&
      latestDecisionEdge >= 3
    ) {
      detectedPatterns.push('disciplined_patience');
      disciplinedEvidence.push({
        ticker: tx.ticker,
        text: `${tx.ticker} (${formatDateRo(tx.date)}): teză calmă cu riscuri notate, rezultat ${formatPercent(latestDecisionEdge, 1, true)}.`,
      });
    }

    return {
      transaction: tx,
      companyName: company?.name ?? tx.ticker,
      entry,
      currentPrice,
      returnSinceTradePercent,
      targetUpsideExpectedPercent,
      targetHitOrExceeded,
      checkpoints,
      detectedPatterns,
    };
  });

  // Agregare tipare comportamentale
  const patterns: BehavioralPatternInsight[] = [];

  if (panicEvidence.length > 0) {
    patterns.push({
      id: 'pattern-panic',
      type: 'panic_selling',
      title: 'Vânzări din panică / teamă',
      severity: 'ridicat',
      count: panicEvidence.length,
      affectedTickers: Array.from(new Set(panicEvidence.map((e) => e.ticker))),
      evidenceRo: panicEvidence.map((e) => e.text),
      recommendationRo:
        'Înainte de a vinde pe scăderi, recitește motivul și criteriile de invalidare ale tezei; aplică o pauză de 48 de ore între decizie și execuție.',
    });
  }

  if (fomoEvidence.length > 0) {
    patterns.push({
      id: 'pattern-fomo',
      type: 'fomo_chasing',
      title: 'Cumpărări din FOMO / entuziasm',
      severity: 'ridicat',
      count: fomoEvidence.length,
      affectedTickers: Array.from(new Set(fomoEvidence.map((e) => e.ticker))),
      evidenceRo: fomoEvidence.map((e) => e.text),
      recommendationRo:
        'Evită achizițiile impulsive după raliuri sau recomandări virale; stabilește un preț de intrare disciplinat cu o alertă de preț în locul urmăririi pieței.',
    });
  }

  if (overconfidenceEvidence.length > 0) {
    patterns.push({
      id: 'pattern-overconfidence',
      type: 'overconfidence',
      title: 'Exces de încredere și ținte nerealiste',
      severity: 'moderat',
      count: overconfidenceEvidence.length,
      affectedTickers: Array.from(new Set(overconfidenceEvidence.map((e) => e.ticker))),
      evidenceRo: overconfidenceEvidence.map((e) => e.text),
      recommendationRo:
        'Notează obligatoriu cel puțin 2 riscuri majore înainte de cumpărare și calibrează prețul țintă pe intervale realiste (10–20%/an, nu prognoze extreme).',
    });
  }

  if (disciplinedEvidence.length > 0) {
    patterns.push({
      id: 'pattern-disciplined',
      type: 'disciplined_patience',
      title: 'Decizii calme și disciplinate confirmate',
      severity: 'pozitiv',
      count: disciplinedEvidence.length,
      affectedTickers: Array.from(new Set(disciplinedEvidence.map((e) => e.ticker))),
      evidenceRo: disciplinedEvidence.map((e) => e.text),
      recommendationRo:
        'Continuă să documentezi atât motivul, cât și riscurile în stare calmă — istoricul arată o calitate mai bună a deciziilor când emoțiile sunt ținute sub control.',
    });
  }

  const getReviewDecisionEdge = (r: DecisionReview): number | null => {
    const cp = getLatestRealizedCheckpoint(r.checkpoints);
    if (cp?.decisionEdgePercent !== null && cp?.decisionEdgePercent !== undefined) {
      return cp.decisionEdgePercent;
    }
    if (r.returnSinceTradePercent !== null) {
      return getEffectiveDecisionReturn(r.transaction.type, r.returnSinceTradePercent);
    }
    return null;
  };

  // Statistici per emoție
  const emotionStats: EmotionPerformanceStat[] = DECISION_EMOTIONS.map((meta) => {
    const matching = reviews.filter((r) => r.entry?.emotion === meta.id);
    const edges = matching
      .map(getReviewDecisionEdge)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const avgDecisionReturnPercent =
      edges.length > 0 ? edges.reduce((s, v) => s + v, 0) / edges.length : null;
    const winRatePercent =
      edges.length > 0 ? (edges.filter((v) => v > 0).length / edges.length) * 100 : null;

    return {
      emotion: meta.id,
      label: meta.label,
      count: matching.length,
      buyCount: matching.filter((r) => r.transaction.type === 'BUY').length,
      sellCount: matching.filter((r) => r.transaction.type === 'SELL').length,
      avgDecisionReturnPercent,
      winRatePercent,
    };
  }).filter((s) => s.count > 0);

  // Sumar global
  const documentedReviews = reviews.filter((r) => r.entry !== null);
  const reachedCheckpoints = reviews.flatMap((r) =>
    r.checkpoints.filter(
      (cp) => cp.reached && cp.outcomeStatus !== 'in_asteptare',
    ),
  );
  const confirmedCheckpoints = reachedCheckpoints.filter(
    (cp) => cp.outcomeStatus === 'confirmat',
  );

  const calmEdges = reviews
    .filter((r) => r.entry?.emotion === 'calm_analitic' || r.entry?.emotion === 'neutru')
    .map(getReviewDecisionEdge)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const emotionalEdges = reviews
    .filter((r) => r.entry && EMOTION_MAP[r.entry.emotion].category === 'riscant')
    .map(getReviewDecisionEdge)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const bestEmotion =
    [...emotionStats]
      .filter((s) => s.avgDecisionReturnPercent !== null)
      .sort(
        (a, b) =>
          (b.avgDecisionReturnPercent ?? Number.NEGATIVE_INFINITY) -
          (a.avgDecisionReturnPercent ?? Number.NEGATIVE_INFINITY),
      )[0] ?? null;

  return {
    totalTransactions: transactions.length,
    documentedCount: documentedReviews.length,
    documentationRatePercent:
      transactions.length > 0 ? (documentedReviews.length / transactions.length) * 100 : 0,
    evaluatedCheckpointsCount: reachedCheckpoints.length,
    confirmedCheckpointsCount: confirmedCheckpoints.length,
    thesisAccuracyPercent:
      reachedCheckpoints.length > 0
        ? (confirmedCheckpoints.length / reachedCheckpoints.length) * 100
        : null,
    avgCalmReturnPercent:
      calmEdges.length > 0 ? calmEdges.reduce((s, v) => s + v, 0) / calmEdges.length : null,
    avgEmotionalReturnPercent:
      emotionalEdges.length > 0
        ? emotionalEdges.reduce((s, v) => s + v, 0) / emotionalEdges.length
        : null,
    bestEmotion,
    patterns,
    emotionStats,
    reviews,
  };
}
