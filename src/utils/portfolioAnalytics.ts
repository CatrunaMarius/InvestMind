/**
 * Calcule financiare pure pentru Modulul de Analiză a Portofoliului:
 * - Randament: total, CAGR, TWR (Time-Weighted Return), XIRR (Newton-Raphson + bisecție)
 * - Risc: volatilitate anualizată, drawdown maxim, Beta față de benchmark, Sharpe, Sortino, VaR istoric 95%
 * - Matrice de corelație Pearson între poziții
 * - Alertă concentrare excesivă (companie, sector, țară)
 * - Comparare normalizată (Base 100) cu benchmark (S&P 500, MSCI World, BET)
 * - Calculator de rebalansare țintă
 * - Simulări Monte Carlo (Geometric Brownian Motion cu intervale P10/P25/P50/P75/P90)
 */
import type {
  BenchmarkComparisonPoint,
  BenchmarkDefinition,
  CompanyProfile,
  ConcentrationBreach,
  ConcentrationThresholds,
  CorrelationMatrix,
  CurrencyCode,
  IndustryExposureItem,
  MarketDropPortfolioSnapshot,
  MarketDropPositionImpact,
  MarketDropShockMode,
  MarketDropSimulationResult,
  MonteCarloSummary,
  MonteCarloYearPoint,
  PortfolioSummary,
  PricePoint,
  RebalanceRow,
  ReturnMetrics,
  RiskMetrics,
  SectorExposureNode,
  SectorIndustryExposureSummary,
  Transaction,
  TreemapRect,
} from '../types/finance';
import { BENCHMARKS } from '../data/benchmarks';
import { convertCurrency } from './portfolioCalc';

const MS_PER_DAY = 86_400_000;

function daysBetween(isoStart: string, isoEnd: string): number {
  const t1 = new Date(isoStart).getTime();
  const t2 = new Date(isoEnd).getTime();
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return (t2 - t1) / MS_PER_DAY;
}

function findPriceAtOrBefore(
  series: PricePoint[],
  targetDate: string,
  fallbackPrice: number,
): number {
  if (!series || series.length === 0) return fallbackPrice;
  let chosen = series[0].close;
  for (const pt of series) {
    if (pt.date <= targetDate) {
      chosen = pt.close;
    } else {
      break;
    }
  }
  return chosen > 0 ? chosen : fallbackPrice;
}

function getAllReferenceDates(
  companiesByTicker: Record<string, CompanyProfile>,
  tickers: string[],
  benchmark?: BenchmarkDefinition,
): string[] {
  const fromBenchmark = benchmark?.history1Y.map((p) => p.date) ?? [];
  if (fromBenchmark.length >= 2) {
    return [...fromBenchmark].sort();
  }
  for (const t of tickers) {
    const pts = companiesByTicker[t]?.priceHistory['1A'];
    if (pts && pts.length >= 2) {
      return pts.map((p) => p.date).sort();
    }
  }
  return [];
}

function computePortfolioMarketValueAtDate(
  holdings: Map<string, number>,
  companiesByTicker: Record<string, CompanyProfile>,
  dateIso: string,
  displayCurrency: CurrencyCode,
): number {
  let total = 0;
  for (const [ticker, qty] of holdings.entries()) {
    if (qty <= 0) continue;
    const comp = companiesByTicker[ticker];
    if (!comp) continue;
    const series = comp.priceHistory['1A']?.length
      ? comp.priceHistory['1A']
      : comp.priceHistory['6L'];
    const priceNative = findPriceAtOrBefore(series, dateIso, comp.currentPrice);
    total += convertCurrency(qty * priceNative, comp.currency, displayCurrency);
  }
  return total;
}

/**
 * Calculează XIRR (Extended Internal Rate of Return) folosind fluxuri reale datate:
 * - BUY => flux negativ -(quantity * price + commission)
 * - SELL => flux pozitiv +(quantity * price - commission)
 * - Valoarea curentă la data evaluării => flux pozitiv terminal
 */
export function calculateXirr(
  cashflows: Array<{ date: string; amount: number }>,
): number | null {
  if (cashflows.length < 2) return null;
  const sorted = [...cashflows].sort((a, b) => a.date.localeCompare(b.date));
  const hasPositive = sorted.some((c) => c.amount > 0);
  const hasNegative = sorted.some((c) => c.amount < 0);
  if (!hasPositive || !hasNegative) return null;

  const t0 = sorted[0].date;
  const tLast = sorted[sorted.length - 1].date;
  const totalDays = daysBetween(t0, tLast);
  if (totalDays < 7) return null; // Prea scurt pentru anualizare realistă

  const yearFracs = sorted.map((c) => daysBetween(t0, c.date) / 365);

  const npv = (rate: number): number => {
    if (rate <= -0.9999) return Number.POSITIVE_INFINITY;
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) {
      sum += sorted[i].amount / Math.pow(1 + rate, yearFracs[i]);
    }
    return sum;
  };

  const dNpv = (rate: number): number => {
    if (rate <= -0.9999) return 0;
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) {
      const t = yearFracs[i];
      if (t !== 0) {
        sum -= (t * sorted[i].amount) / Math.pow(1 + rate, t + 1);
      }
    }
    return sum;
  };

  // Newton-Raphson cu pornire din 0.1
  let rate = 0.1;
  for (let iter = 0; iter < 60; iter++) {
    const val = npv(rate);
    if (Math.abs(val) < 1e-6) {
      return Number.isFinite(rate) ? rate * 100 : null;
    }
    const deriv = dNpv(rate);
    if (Math.abs(deriv) < 1e-10) break;
    const next = rate - val / deriv;
    if (!Number.isFinite(next) || next <= -0.99 || next > 20) break;
    if (Math.abs(next - rate) < 1e-7) {
      return next * 100;
    }
    rate = next;
  }

  // Fallback robust prin bisecție în intervalul [-0.95, 10.0]
  let low = -0.95;
  let high = 10.0;
  let fLow = npv(low);
  let fHigh = npv(high);
  if (!Number.isFinite(fLow) || !Number.isFinite(fHigh) || fLow * fHigh > 0) {
    return null;
  }

  for (let iter = 0; iter < 80; iter++) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-6 || (high - low) / 2 < 1e-7) {
      return mid * 100;
    }
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return ((low + high) / 2) * 100;
}

/**
 * Calculează TWR (Time-Weighted Return) prin împărțirea în sub-perioade la fiecare dată de tranzacție.
 */
export function calculateTwr(
  transactions: Transaction[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
  finalValue: number,
  evaluationDate: string,
): number | null {
  if (transactions.length === 0 || finalValue <= 0) return null;

  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map<string, Transaction[]>();
  for (const tx of sorted) {
    const arr = byDate.get(tx.date) ?? [];
    arr.push(tx);
    byDate.set(tx.date, arr);
  }
  const uniqueDates = Array.from(byDate.keys()).sort();

  const holdings = new Map<string, number>();
  let twrFactor = 1;
  let prevEndValue = 0;

  for (const date of uniqueDates) {
    const txs = byDate.get(date) ?? [];
    const valueBeforeFlow = computePortfolioMarketValueAtDate(
      holdings,
      companiesByTicker,
      date,
      displayCurrency,
    );

    if (prevEndValue > 0) {
      const subReturn = valueBeforeFlow / prevEndValue;
      if (Number.isFinite(subReturn) && subReturn > 0) {
        twrFactor *= subReturn;
      }
    }

    let netExternalFlow = 0;
    for (const tx of txs) {
      const ticker = tx.ticker.trim().toUpperCase();
      if (tx.type === 'SPLIT') {
        const factor = tx.splitRatio && tx.splitRatio > 0 ? tx.splitRatio : tx.quantity;
        const curQty = holdings.get(ticker) ?? 0;
        if (curQty > 0 && factor > 0) {
          holdings.set(ticker, curQty * factor);
        }
        continue;
      }
      const commDisplay = convertCurrency(tx.commission, tx.currency, displayCurrency);
      if (tx.type === 'STOCK_DIVIDEND') {
        holdings.set(ticker, (holdings.get(ticker) ?? 0) + Math.max(0, tx.quantity));
        netExternalFlow += commDisplay;
        continue;
      }
      const grossDisplay = convertCurrency(
        tx.quantity * tx.price,
        tx.currency,
        displayCurrency,
      );
      if (tx.type === 'BUY') {
        holdings.set(ticker, (holdings.get(ticker) ?? 0) + tx.quantity);
        netExternalFlow += grossDisplay + commDisplay;
      } else {
        const curQty = holdings.get(ticker) ?? 0;
        holdings.set(ticker, Math.max(0, curQty - tx.quantity));
        netExternalFlow -= Math.max(0, grossDisplay - commDisplay);
      }
    }

    const valueAfterFlow = computePortfolioMarketValueAtDate(
      holdings,
      companiesByTicker,
      date,
      displayCurrency,
    );
    // Dacă valoarea de piață la momentul tranzacției e disponibilă, o folosim; altfel fluxul net
    prevEndValue = valueAfterFlow > 0 ? valueAfterFlow : Math.max(0, valueBeforeFlow + netExternalFlow);
  }

  // Ultima sub-perioadă până la valoarea curentă finală
  if (prevEndValue > 0 && evaluationDate >= uniqueDates[uniqueDates.length - 1]) {
    twrFactor *= finalValue / prevEndValue;
  }

  return (twrFactor - 1) * 100;
}

/**
 * Calculează toți indicatorii de randament: Total, CAGR, TWR, XIRR.
 */
export function calculateReturnMetrics(
  transactions: Transaction[],
  summary: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  evaluationDate = '2026-12-01',
): ReturnMetrics {
  const totalReturnValue = summary.totalProfitLoss;
  const totalReturnPercent = summary.totalProfitLossPercent;

  if (transactions.length === 0 || summary.totalInvested <= 0 || summary.totalValue <= 0) {
    return {
      totalReturnPercent,
      totalReturnValue,
      cagrPercent: null,
      twrPercent: null,
      xirrPercent: null,
      yearsSpan: 0,
    };
  }

  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const firstDate = sorted[0].date;
  const spanDays = Math.max(1, daysBetween(firstDate, evaluationDate));
  const yearsSpan = spanDays / 365;

  const cagrPercent =
    yearsSpan >= 0.08 && summary.totalInvested > 0
      ? (Math.pow(summary.totalValue / summary.totalInvested, 1 / yearsSpan) - 1) * 100
      : null;

  const twrPercent = calculateTwr(
    sorted,
    companiesByTicker,
    summary.displayCurrency,
    summary.totalValue,
    evaluationDate,
  );

  const cashflows = sorted
    .map((tx) => {
      if (tx.type === 'SPLIT') {
        return { date: tx.date, amount: 0 };
      }
      if (tx.type === 'STOCK_DIVIDEND') {
        const comm = tx.commission > 0 ? -convertCurrency(tx.commission, tx.currency, summary.displayCurrency) : 0;
        return { date: tx.date, amount: comm };
      }
      const gross = tx.quantity * tx.price;
      const amountInDisplay =
        tx.type === 'BUY'
          ? -convertCurrency(gross + tx.commission, tx.currency, summary.displayCurrency)
          : convertCurrency(Math.max(0, gross - tx.commission), tx.currency, summary.displayCurrency);
      return { date: tx.date, amount: amountInDisplay };
    })
    .filter((cf) => Math.abs(cf.amount) > 0.0001);
  cashflows.push({ date: evaluationDate, amount: summary.totalValue });

  const xirrPercent = calculateXirr(cashflows);

  return {
    totalReturnPercent,
    totalReturnValue,
    cagrPercent,
    twrPercent,
    xirrPercent,
    yearsSpan,
  };
}

/**
 * Construiește seria normalizată a portofoliului (pe baza ponderilor curente) și o compară
 * cu un benchmark (Base 100), returnând și seriile de randamente periodice pentru calculul riscului.
 */
export function buildBenchmarkComparison(
  summary: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  benchmark: BenchmarkDefinition,
): {
  points: BenchmarkComparisonPoint[];
  portfolioPeriodReturns: number[];
  benchmarkPeriodReturns: number[];
  dates: string[];
  alphaPercent: number | null;
} {
  if (summary.positions.length === 0 || benchmark.history1Y.length < 2) {
    return {
      points: [],
      portfolioPeriodReturns: [],
      benchmarkPeriodReturns: [],
      dates: [],
      alphaPercent: null,
    };
  }

  const dates = getAllReferenceDates(
    companiesByTicker,
    summary.positions.map((p) => p.ticker),
    benchmark,
  );
  if (dates.length < 2) {
    return {
      points: [],
      portfolioPeriodReturns: [],
      benchmarkPeriodReturns: [],
      dates: [],
      alphaPercent: null,
    };
  }

  const holdings = new Map<string, number>();
  for (const pos of summary.positions) {
    holdings.set(pos.ticker, pos.quantity);
  }

  const portfolioValues = dates.map((d) =>
    computePortfolioMarketValueAtDate(holdings, companiesByTicker, d, summary.displayCurrency),
  );
  const benchmarkValues = dates.map((d) =>
    findPriceAtOrBefore(benchmark.history1Y, d, benchmark.history1Y[0].close),
  );

  const p0 = portfolioValues[0];
  const b0 = benchmarkValues[0];
  if (p0 <= 0 || b0 <= 0) {
    return {
      points: [],
      portfolioPeriodReturns: [],
      benchmarkPeriodReturns: [],
      dates: [],
      alphaPercent: null,
    };
  }

  const points: BenchmarkComparisonPoint[] = dates.map((date, idx) => {
    const pIdx = (portfolioValues[idx] / p0) * 100;
    const bIdx = (benchmarkValues[idx] / b0) * 100;
    return {
      date,
      portfolioIndex: Number(pIdx.toFixed(2)),
      benchmarkIndex: Number(bIdx.toFixed(2)),
      portfolioReturnPercent: Number((pIdx - 100).toFixed(2)),
      benchmarkReturnPercent: Number((bIdx - 100).toFixed(2)),
    };
  });

  const portfolioPeriodReturns: number[] = [];
  const benchmarkPeriodReturns: number[] = [];
  for (let i = 1; i < portfolioValues.length; i++) {
    const rP = portfolioValues[i - 1] > 0 ? portfolioValues[i] / portfolioValues[i - 1] - 1 : 0;
    const rB = benchmarkValues[i - 1] > 0 ? benchmarkValues[i] / benchmarkValues[i - 1] - 1 : 0;
    portfolioPeriodReturns.push(rP);
    benchmarkPeriodReturns.push(rB);
  }

  const last = points[points.length - 1];
  const alphaPercent = last ? last.portfolioReturnPercent - last.benchmarkReturnPercent : null;

  return {
    points,
    portfolioPeriodReturns,
    benchmarkPeriodReturns,
    dates,
    alphaPercent,
  };
}

/**
 * Calculează toți indicatorii de risc: Volatilitate, Max Drawdown, Beta, Sharpe, Sortino, VaR istoric 95%.
 */
export function calculateRiskMetrics(
  summary: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  benchmark: BenchmarkDefinition,
  riskFreeRatePercent = 4.0,
): RiskMetrics {
  const { points, portfolioPeriodReturns, benchmarkPeriodReturns, dates } =
    buildBenchmarkComparison(summary, companiesByTicker, benchmark);

  if (portfolioPeriodReturns.length < 3 || points.length < 4) {
    return {
      volatilityPercent: null,
      maxDrawdownPercent: null,
      maxDrawdownPeriod: null,
      beta: null,
      sharpeRatio: null,
      sortinoRatio: null,
      var95Percent: null,
      var95Value: null,
      riskFreeRatePercent,
    };
  }

  // Determinăm numărul mediu de perioade pe an din datele efective
  const spanDays = Math.max(14, daysBetween(dates[0], dates[dates.length - 1]));
  const periodsPerYear = (portfolioPeriodReturns.length / spanDays) * 365;

  const n = portfolioPeriodReturns.length;
  const meanP = portfolioPeriodReturns.reduce((s, r) => s + r, 0) / n;
  const varianceP =
    portfolioPeriodReturns.reduce((s, r) => s + Math.pow(r - meanP, 2), 0) / Math.max(1, n - 1);
  const stdDevPeriod = Math.sqrt(varianceP);
  const volatilityPercent = stdDevPeriod * Math.sqrt(periodsPerYear) * 100;

  // Randament anualizat geometric al seriei comparate
  const totalSeriesFactor = points[points.length - 1].portfolioIndex / points[0].portfolioIndex;
  const years = spanDays / 365;
  const annualizedSeriesReturn =
    years > 0 && totalSeriesFactor > 0
      ? (Math.pow(totalSeriesFactor, 1 / years) - 1) * 100
      : meanP * periodsPerYear * 100;

  // Sharpe Ratio
  const excessReturn = annualizedSeriesReturn - riskFreeRatePercent;
  const sharpeRatio = volatilityPercent > 0.001 ? excessReturn / volatilityPercent : null;

  // Sortino Ratio (folosește deviația negativă sub pragul periodic fără risc)
  const rfPeriod = riskFreeRatePercent / 100 / periodsPerYear;
  const downsideSquaredSum = portfolioPeriodReturns.reduce((acc, r) => {
    const diff = Math.min(0, r - rfPeriod);
    return acc + diff * diff;
  }, 0);
  const downsideStdPeriod = Math.sqrt(downsideSquaredSum / n);
  const downsideAnnualPercent = downsideStdPeriod * Math.sqrt(periodsPerYear) * 100;
  const sortinoRatio =
    downsideAnnualPercent > 0.001 ? excessReturn / downsideAnnualPercent : null;

  // Beta față de benchmark
  const meanB = benchmarkPeriodReturns.reduce((s, r) => s + r, 0) / n;
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    cov += (portfolioPeriodReturns[i] - meanP) * (benchmarkPeriodReturns[i] - meanB);
    varB += Math.pow(benchmarkPeriodReturns[i] - meanB, 2);
  }
  const beta = varB > 1e-12 ? cov / varB : null;

  // Drawdown maxim
  let peak = points[0].portfolioIndex;
  let peakDate = points[0].date;
  let maxDd = 0;
  let ddPeriod: string | null = null;

  for (const pt of points) {
    if (pt.portfolioIndex > peak) {
      peak = pt.portfolioIndex;
      peakDate = pt.date;
    }
    const dd = (pt.portfolioIndex - peak) / peak;
    if (dd < maxDd) {
      maxDd = dd;
      ddPeriod = `${peakDate} → ${pt.date}`;
    }
  }
  const maxDrawdownPercent = maxDd * 100;

  // VaR istoric 95% (percentila de 5% a randamentelor periodice)
  const sortedReturns = [...portfolioPeriodReturns].sort((a, b) => a - b);
  const varIdx = Math.max(0, Math.floor(0.05 * sortedReturns.length));
  const varReturn = sortedReturns[varIdx]; // ex: -0.042
  const var95Percent = varReturn * 100;
  const var95Value = summary.totalValue * Math.abs(Math.min(0, varReturn));

  return {
    volatilityPercent,
    maxDrawdownPercent,
    maxDrawdownPeriod: ddPeriod,
    beta,
    sharpeRatio,
    sortinoRatio,
    var95Percent,
    var95Value,
    riskFreeRatePercent,
  };
}

/**
 * Calculează matricea de corelație Pearson între pozițiile active din portofoliu.
 */
export function calculateCorrelationMatrix(
  summary: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
): CorrelationMatrix {
  const tickers = summary.positions
    .map((p) => p.ticker)
    .filter((t) => (companiesByTicker[t]?.priceHistory['1A']?.length ?? 0) >= 4);

  if (tickers.length === 0) {
    return { tickers: [], matrix: [] };
  }

  const dates = getAllReferenceDates(companiesByTicker, tickers);
  const returnSeriesByTicker = new Map<string, number[]>();

  for (const ticker of tickers) {
    const comp = companiesByTicker[ticker];
    const prices = dates.map((d) =>
      findPriceAtOrBefore(comp.priceHistory['1A'], d, comp.currentPrice),
    );
    const rets: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      rets.push(prices[i - 1] > 0 ? prices[i] / prices[i - 1] - 1 : 0);
    }
    returnSeriesByTicker.set(ticker, rets);
  }

  const matrix: number[][] = tickers.map((rowTicker) =>
    tickers.map((colTicker) => {
      if (rowTicker === colTicker) return 1;
      const a = returnSeriesByTicker.get(rowTicker) ?? [];
      const b = returnSeriesByTicker.get(colTicker) ?? [];
      const len = Math.min(a.length, b.length);
      if (len < 3) return 0;

      const meanA = a.slice(0, len).reduce((s, v) => s + v, 0) / len;
      const meanB = b.slice(0, len).reduce((s, v) => s + v, 0) / len;
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (let i = 0; i < len; i++) {
        const da = a[i] - meanA;
        const db = b[i] - meanB;
        num += da * db;
        denA += da * da;
        denB += db * db;
      }
      const denom = Math.sqrt(denA * denB);
      if (denom <= 1e-12) return 0;
      return Math.max(-1, Math.min(1, Number((num / denom).toFixed(2))));
    }),
  );

  return { tickers, matrix };
}

/**
 * Verifică pragurile de concentrare excesivă (companie, sector, țară).
 */
export function evaluateConcentrationBreaches(
  summary: PortfolioSummary,
  thresholds: ConcentrationThresholds,
): ConcentrationBreach[] {
  const breaches: ConcentrationBreach[] = [];

  for (const item of summary.byCompany) {
    if (item.percent > thresholds.maxCompanyPercent) {
      breaches.push({
        dimension: 'Companie',
        label: item.label,
        actualPercent: item.percent,
        thresholdPercent: thresholds.maxCompanyPercent,
        excessPercent: item.percent - thresholds.maxCompanyPercent,
      });
    }
  }

  for (const item of summary.bySector) {
    if (item.percent > thresholds.maxSectorPercent) {
      breaches.push({
        dimension: 'Sector',
        label: item.label,
        actualPercent: item.percent,
        thresholdPercent: thresholds.maxSectorPercent,
        excessPercent: item.percent - thresholds.maxSectorPercent,
      });
    }
  }

  for (const item of summary.byCountry) {
    if (item.percent > thresholds.maxCountryPercent) {
      breaches.push({
        dimension: 'Țară',
        label: item.label,
        actualPercent: item.percent,
        thresholdPercent: thresholds.maxCountryPercent,
        excessPercent: item.percent - thresholds.maxCountryPercent,
      });
    }
  }

  return breaches.sort((a, b) => b.excessPercent - a.excessPercent);
}

/**
 * Calculează planul de rebalansare în funcție de alocările țintă (%) și eventualul numerar nou.
 */
export function calculateRebalancePlan(
  summary: PortfolioSummary,
  targetWeightsByTicker: Record<string, number>,
  additionalCash = 0,
): {
  rows: RebalanceRow[];
  totalTargetPercent: number;
  targetPortfolioValue: number;
} {
  const extra = Math.max(0, Number.isFinite(additionalCash) ? additionalCash : 0);
  const targetPortfolioValue = summary.totalValue + extra;
  let totalTargetPercent = 0;

  const rows: RebalanceRow[] = summary.positions.map((pos) => {
    const rawTarget = targetWeightsByTicker[pos.ticker] ?? pos.weightPercent;
    const targetWeightPercent = Math.max(0, Number.isFinite(rawTarget) ? rawTarget : 0);
    totalTargetPercent += targetWeightPercent;

    const targetValue = (targetPortfolioValue * targetWeightPercent) / 100;
    const deltaValue = targetValue - pos.marketValueDisplay;

    const priceInDisplay = convertCurrency(
      pos.currentPriceNative,
      pos.nativeCurrency,
      summary.displayCurrency,
    );
    const estimatedShares = priceInDisplay > 0 ? Math.abs(deltaValue) / priceInDisplay : 0;

    let action: RebalanceRow['action'] = 'HOLD';
    if (deltaValue > 10) action = 'BUY';
    else if (deltaValue < -10) action = 'SELL';

    return {
      ticker: pos.ticker,
      companyName: pos.companyName,
      currentValue: pos.marketValueDisplay,
      currentWeightPercent: pos.weightPercent,
      targetWeightPercent,
      targetValue,
      deltaValue,
      estimatedShares,
      action,
    };
  });

  return {
    rows,
    totalTargetPercent,
    targetPortfolioValue,
  };
}

/**
 * PRNG determinist (Mulberry32) pentru simulări Monte Carlo reproductibile.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function quantile(sortedValues: number[], q: number): number {
  if (sortedValues.length === 0) return 0;
  const pos = (sortedValues.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedValues[base + 1] !== undefined) {
    return sortedValues[base] + rest * (sortedValues[base + 1] - sortedValues[base]);
  }
  return sortedValues[base];
}

/**
 * Simulare Monte Carlo folosind Geometric Brownian Motion la pas lunar,
 * returnând benzile de încredere P10, P25, P50, P75, P90 pentru fiecare an.
 */
export function runMonteCarloSimulation(params: {
  initialValue: number;
  monthlyContribution: number;
  expectedReturnPercent: number;
  volatilityPercent: number;
  years: number;
  simulations?: number;
  seed?: number;
}): MonteCarloSummary {
  const years = Math.max(1, Math.min(40, Math.round(params.years)));
  const simulations = Math.max(50, Math.min(2000, params.simulations ?? 400));
  const initialValue = Math.max(0, params.initialValue);
  const monthlyContribution = Math.max(0, params.monthlyContribution);
  const mu = params.expectedReturnPercent / 100;
  const sigma = Math.max(0.01, params.volatilityPercent / 100);
  const dt = 1 / 12;
  const drift = (mu - 0.5 * sigma * sigma) * dt;
  const diffusion = sigma * Math.sqrt(dt);

  const rand = createSeededRng(params.seed ?? 20261201);

  // Matrice [an][simulare]
  const valuesByYear: number[][] = Array.from({ length: years + 1 }, () => []);

  for (let sim = 0; sim < simulations; sim++) {
    let val = initialValue;
    valuesByYear[0].push(val);

    for (let y = 1; y <= years; y++) {
      for (let m = 0; m < 12; m++) {
        const z = sampleStandardNormal(rand);
        val = val * Math.exp(drift + diffusion * z) + monthlyContribution;
      }
      valuesByYear[y].push(Math.max(0, val));
    }
  }

  const points: MonteCarloYearPoint[] = [];
  for (let y = 0; y <= years; y++) {
    const sorted = [...valuesByYear[y]].sort((a, b) => a - b);
    points.push({
      year: y,
      p10: Number(quantile(sorted, 0.1).toFixed(2)),
      p25: Number(quantile(sorted, 0.25).toFixed(2)),
      p50: Number(quantile(sorted, 0.5).toFixed(2)),
      p75: Number(quantile(sorted, 0.75).toFixed(2)),
      p90: Number(quantile(sorted, 0.9).toFixed(2)),
      contributed: Number((initialValue + monthlyContribution * 12 * y).toFixed(2)),
    });
  }

  const last = points[points.length - 1];
  return {
    years,
    simulations,
    expectedReturnPercent: params.expectedReturnPercent,
    volatilityPercent: params.volatilityPercent,
    monthlyContribution,
    points,
    finalP10: last.p10,
    finalP50: last.p50,
    finalP90: last.p90,
    totalContributed: last.contributed,
  };
}

/**
 * Calculează Beta istoric (1A) al unei poziții individuale față de benchmark-ul selectat.
 * Returnează null dacă istoricul de preț este insuficient.
 */
export function calculatePositionBeta(
  company: CompanyProfile | undefined,
  benchmark: BenchmarkDefinition = BENCHMARKS.SP500,
): number | null {
  if (!company) return null;
  const priceSeries = company.priceHistory['1A'];
  const benchSeries = benchmark.history1Y;
  if (!priceSeries || priceSeries.length < 4 || benchSeries.length < 4) {
    return null;
  }

  const dates = Array.from(
    new Set([...priceSeries.map((p) => p.date), ...benchSeries.map((p) => p.date)]),
  ).sort();
  if (dates.length < 4) return null;

  const assetReturns: number[] = [];
  const benchReturns: number[] = [];

  for (let i = 1; i < dates.length; i++) {
    const pPrev = findPriceAtOrBefore(priceSeries, dates[i - 1], company.currentPrice);
    const pCurr = findPriceAtOrBefore(priceSeries, dates[i], company.currentPrice);
    const bPrev = findPriceAtOrBefore(benchSeries, dates[i - 1], benchSeries[0].close);
    const bCurr = findPriceAtOrBefore(benchSeries, dates[i], benchSeries[0].close);
    if (pPrev > 0 && bPrev > 0) {
      assetReturns.push(pCurr / pPrev - 1);
      benchReturns.push(bCurr / bPrev - 1);
    }
  }

  if (assetReturns.length < 3) return null;
  const n = assetReturns.length;
  const meanA = assetReturns.reduce((s, r) => s + r, 0) / n;
  const meanB = benchReturns.reduce((s, r) => s + r, 0) / n;

  let cov = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    cov += (assetReturns[i] - meanA) * (benchReturns[i] - meanB);
    varB += Math.pow(benchReturns[i] - meanB, 2);
  }
  if (varB <= 1e-12) return null;
  const rawBeta = cov / varB;
  return Number(Math.max(0.15, Math.min(2.5, rawBeta)).toFixed(2));
}

/**
 * Simulează impactul unei scăderi ipotetice a pieței (ex: -10%, -20%, -30%)
 * asupra valorii totale a portofoliului, a pozițiilor individuale și a alocării de numerar (cash %).
 */
export function simulateMarketDropScenario(params: {
  summary: PortfolioSummary;
  companiesByTicker: Record<string, CompanyProfile>;
  dropPercent: number;
  currentCashDisplay: number;
  shockMode?: MarketDropShockMode;
  benchmark?: BenchmarkDefinition;
}): MarketDropSimulationResult {
  const {
    summary,
    companiesByTicker,
    dropPercent,
    currentCashDisplay,
    shockMode = 'uniform',
    benchmark = BENCHMARKS.SP500,
  } = params;

  const rawMagnitude = Number.isFinite(dropPercent) ? Math.abs(dropPercent) : 0;
  const dropMagnitude = Math.min(100, Math.max(0, rawMagnitude));
  const safeCash = Math.max(0, Number.isFinite(currentCashDisplay) ? currentCashDisplay : 0);

  const investedBefore = Math.max(0, summary.totalValue);
  const totalWealthBefore = investedBefore + safeCash;
  const beforeCashAlloc =
    totalWealthBefore > 0 ? Number(((safeCash / totalWealthBefore) * 100).toFixed(2)) : 0;
  const before: MarketDropPortfolioSnapshot = {
    investedValue: Number(investedBefore.toFixed(2)),
    cashValue: Number(safeCash.toFixed(2)),
    totalWealthValue: Number(totalWealthBefore.toFixed(2)),
    equityAllocationPercent:
      totalWealthBefore > 0 ? Number((100 - beforeCashAlloc).toFixed(2)) : 0,
    cashAllocationPercent: beforeCashAlloc,
  };

  const preliminary = summary.positions.map((pos) => {
    const comp = companiesByTicker[pos.ticker];
    const computedBeta =
      shockMode === 'beta_adjusted' ? calculatePositionBeta(comp, benchmark) : null;
    const betaAvailable = shockMode === 'uniform' ? true : computedBeta !== null;
    const betaUsed = shockMode === 'beta_adjusted' ? (computedBeta ?? 1) : 1;

    const appliedDropMag = Math.min(100, Math.max(0, dropMagnitude * betaUsed));
    const valueBefore = Math.max(0, pos.marketValueDisplay);
    const valueAfter = valueBefore * (1 - appliedDropMag / 100);
    const lossValue = valueAfter - valueBefore;

    return {
      ticker: pos.ticker,
      companyName: pos.companyName,
      sector: pos.sector,
      betaUsed: Number(betaUsed.toFixed(2)),
      betaAvailable,
      appliedDropPercent: appliedDropMag === 0 ? 0 : -Number(appliedDropMag.toFixed(2)),
      valueBefore: Number(valueBefore.toFixed(2)),
      valueAfter: Number(valueAfter.toFixed(2)),
      lossValue: Number(lossValue.toFixed(2)),
    };
  });

  const investedAfterRaw = preliminary.reduce((s, p) => s + p.valueAfter, 0);
  const investedAfter = Number(investedAfterRaw.toFixed(2));
  const totalWealthAfter = Number((investedAfter + safeCash).toFixed(2));

  const positions: MarketDropPositionImpact[] = preliminary
    .map((p) => ({
      ...p,
      weightBeforePercent:
        investedBefore > 0 ? Number(((p.valueBefore / investedBefore) * 100).toFixed(2)) : 0,
      weightAfterPercent:
        investedAfterRaw > 0 ? Number(((p.valueAfter / investedAfterRaw) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => a.lossValue - b.lossValue);

  const afterCashAlloc =
    totalWealthAfter > 0 ? Number(((safeCash / totalWealthAfter) * 100).toFixed(2)) : 0;
  const after: MarketDropPortfolioSnapshot = {
    investedValue: investedAfter,
    cashValue: Number(safeCash.toFixed(2)),
    totalWealthValue: totalWealthAfter,
    equityAllocationPercent:
      totalWealthAfter > 0 ? Number((100 - afterCashAlloc).toFixed(2)) : 0,
    cashAllocationPercent: afterCashAlloc,
  };

  const investedDropPercent =
    investedBefore > 0
      ? Number((((investedAfter - investedBefore) / investedBefore) * 100).toFixed(2))
      : 0;
  const totalWealthDropPercent =
    totalWealthBefore > 0
      ? Number((((totalWealthAfter - totalWealthBefore) / totalWealthBefore) * 100).toFixed(2))
      : 0;
  const investedLossValue = Number((investedAfter - investedBefore).toFixed(2));
  const cashAllocationDeltaPp = Number(
    (after.cashAllocationPercent - before.cashAllocationPercent).toFixed(2),
  );

  return {
    dropPercent: dropMagnitude === 0 ? 0 : -Number(dropMagnitude.toFixed(2)),
    shockMode,
    before,
    after,
    investedDropPercent,
    totalWealthDropPercent,
    investedLossValue,
    cashAllocationDeltaPp,
    positions,
  };
}

/**
 * Calculează expunerea detaliată a portofoliului pe sectoare economice și industrii,
 * inclusiv indicele Herfindahl-Hirschman (HHI), numărul efectiv de sectoare și depășirile pragului de concentrare.
 */
export function buildSectorIndustryExposure(
  summary: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  maxSectorLimitPercent = 35,
): SectorIndustryExposureSummary {
  const safeLimit = Math.max(5, Math.min(100, Number.isFinite(maxSectorLimitPercent) ? maxSectorLimitPercent : 35));
  const positions = summary.positions.filter((p) => p.marketValueDisplay > 0);
  const totalValueDisplay = positions.reduce((s, p) => s + p.marketValueDisplay, 0);

  if (positions.length === 0 || totalValueDisplay <= 0) {
    return {
      totalValueDisplay: 0,
      sectorCount: 0,
      industryCount: 0,
      hhiScore: 0,
      effectiveSectors: 0,
      diversificationRating: 'Fără date',
      maxSectorLimitPercent: safeLimit,
      overweightSectorsCount: 0,
      topSector: null,
      topIndustry: null,
      sectors: [],
      industries: [],
    };
  }

  const sectorMap = new Map<
    string,
    {
      valueDisplay: number;
      tickers: string[];
      industryMap: Map<string, { valueDisplay: number; tickers: string[] }>;
    }
  >();

  const flatIndustryMap = new Map<string, { sector: string; valueDisplay: number; tickers: string[] }>();

  for (const pos of positions) {
    const comp = companiesByTicker[pos.ticker];
    const sector = (pos.sector || comp?.sector || 'Alt sector').trim() || 'Alt sector';
    const rawIndustry = comp?.industry?.trim();
    const industry = rawIndustry && rawIndustry.length > 0 ? rawIndustry : `${sector} (general)`;

    const secEntry = sectorMap.get(sector) ?? {
      valueDisplay: 0,
      tickers: [] as string[],
      industryMap: new Map<string, { valueDisplay: number; tickers: string[] }>(),
    };
    secEntry.valueDisplay += pos.marketValueDisplay;
    secEntry.tickers.push(pos.ticker);

    const indInSec = secEntry.industryMap.get(industry) ?? { valueDisplay: 0, tickers: [] as string[] };
    indInSec.valueDisplay += pos.marketValueDisplay;
    indInSec.tickers.push(pos.ticker);
    secEntry.industryMap.set(industry, indInSec);
    sectorMap.set(sector, secEntry);

    const flatKey = `${sector}::${industry}`;
    const flatInd = flatIndustryMap.get(flatKey) ?? { sector, valueDisplay: 0, tickers: [] as string[] };
    flatInd.valueDisplay += pos.marketValueDisplay;
    flatInd.tickers.push(pos.ticker);
    flatIndustryMap.set(flatKey, flatInd);
  }

  const rawSectors: SectorExposureNode[] = Array.from(sectorMap.entries())
    .map(([sector, entry]): SectorExposureNode => {
      const weightPercent = (entry.valueDisplay / totalValueDisplay) * 100;
      const industries: IndustryExposureItem[] = Array.from(entry.industryMap.entries())
        .map(([industry, ind]) => ({
          industry,
          sector,
          valueDisplay: Number(ind.valueDisplay.toFixed(2)),
          weightPercent: Number(((ind.valueDisplay / totalValueDisplay) * 100).toFixed(2)),
          tickers: ind.tickers,
        }))
        .sort((a, b) => b.valueDisplay - a.valueDisplay);

      return {
        sector,
        valueDisplay: Number(entry.valueDisplay.toFixed(2)),
        weightPercent: Number(weightPercent.toFixed(2)),
        exceedsLimit: weightPercent > safeLimit,
        isTopConcentration: false,
        industries,
        tickers: entry.tickers,
      };
    })
    .sort((a, b) => b.valueDisplay - a.valueDisplay);

  if (rawSectors.length > 0) {
    rawSectors[0].isTopConcentration = true;
  }

  const industries: IndustryExposureItem[] = Array.from(flatIndustryMap.entries())
    .map(([key, entry]) => {
      const industry = key.split('::')[1] ?? key;
      return {
        industry,
        sector: entry.sector,
        valueDisplay: Number(entry.valueDisplay.toFixed(2)),
        weightPercent: Number(((entry.valueDisplay / totalValueDisplay) * 100).toFixed(2)),
        tickers: entry.tickers,
      };
    })
    .sort((a, b) => b.valueDisplay - a.valueDisplay);

  const hhiRaw = rawSectors.reduce((s, sec) => s + sec.weightPercent * sec.weightPercent, 0);
  const hhiScore = Math.round(hhiRaw);
  const effectiveSectors = hhiRaw > 0 ? Number((10000 / hhiRaw).toFixed(2)) : 0;
  const overweightSectorsCount = rawSectors.filter((s) => s.exceedsLimit).length;

  const diversificationRating: SectorIndustryExposureSummary['diversificationRating'] =
    overweightSectorsCount > 0 || hhiScore >= 3200
      ? 'Concentrare ridicată'
      : hhiScore <= 2000 && rawSectors.length >= 4
        ? 'Bine diversificat'
        : 'Diversificare moderată';

  return {
    totalValueDisplay: Number(totalValueDisplay.toFixed(2)),
    sectorCount: rawSectors.length,
    industryCount: industries.length,
    hhiScore,
    effectiveSectors,
    diversificationRating,
    maxSectorLimitPercent: safeLimit,
    overweightSectorsCount,
    topSector: rawSectors[0] ?? null,
    topIndustry: industries[0] ?? null,
    sectors: rawSectors,
    industries,
  };
}

/**
 * Calculează dreptunghiurile proporționale pentru un Treemap interactiv prin partiționare binară echilibrată.
 */
export function computeTreemapRects<T>(
  items: Array<{ item: T; value: number }>,
  width: number,
  height: number,
  xOffset = 0,
  yOffset = 0,
): Array<TreemapRect<T>> {
  const valid = items
    .filter((entry) => Number.isFinite(entry.value) && entry.value > 0)
    .sort((a, b) => b.value - a.value);

  if (valid.length === 0 || width <= 0 || height <= 0) {
    return [];
  }

  const recurse = (
    slice: Array<{ item: T; value: number }>,
    x: number,
    y: number,
    w: number,
    h: number,
  ): Array<TreemapRect<T>> => {
    if (slice.length === 0 || w <= 0 || h <= 0) return [];
    if (slice.length === 1) {
      return [{ item: slice[0].item, x, y, w, h }];
    }

    const total = slice.reduce((s, e) => s + e.value, 0);
    if (total <= 0) return [];

    // Împarte setul în două grupe cu sume cât mai apropiate de 50%
    let sumA = 0;
    let splitIdx = 1;
    for (let i = 0; i < slice.length - 1; i++) {
      sumA += slice[i].value;
      splitIdx = i + 1;
      if (sumA >= total / 2) break;
    }

    const groupA = slice.slice(0, splitIdx);
    const groupB = slice.slice(splitIdx);
    const ratioA = Math.min(1, Math.max(0, sumA / total));

    if (w >= h) {
      const wA = w * ratioA;
      return [
        ...recurse(groupA, x, y, wA, h),
        ...recurse(groupB, x + wA, y, w - wA, h),
      ];
    }

    const hA = h * ratioA;
    return [
      ...recurse(groupA, x, y, w, hA),
      ...recurse(groupB, x, y + hA, w, h - hA),
    ];
  };

  return recurse(valid, xOffset, yOffset, width, height);
}


