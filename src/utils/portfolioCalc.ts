/**
 * Calcule pure pentru portofoliu: agregare tranzacții, preț mediu, profit/pierdere,
 * alocări pe companii/sectoare/țări, evoluție istorică și validare formulare.
 */
import type {
  AllocationSlice,
  CompanyProfile,
  ConcentrationThresholds,
  CurrencyCode,
  DividendTaxConfig,
  PortfolioHistoryPoint,
  PortfolioPosition,
  PortfolioSummary,
  Transaction,
  TransactionType,
  WhatIfAddResult,
} from '../types/finance';
import {
  convertCurrencyAtDate,
  SPOT_FX_TO_USD,
} from './fxRates';
import {
  calculateNetDividend,
  DEFAULT_DIVIDEND_TAX_CONFIG,
} from './dividendCalc';

// Rate de schimb de referință (EUR/USD/RON) pentru agregarea curentă (spot) a portofoliului
export const FX_TO_USD: Record<CurrencyCode, number> = SPOT_FX_TO_USD;

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  isoDate?: string | null,
): number {
  return convertCurrencyAtDate(amount, from, to, isoDate);
}

/**
 * Filtrează lista de tranzacții după portofoliul activ ('ALL' = vedere combinată).
 */
export function filterTransactionsByPortfolio(
  transactions: Transaction[],
  activePortfolioId: string,
): Transaction[] {
  if (!activePortfolioId || activePortfolioId === 'ALL') {
    return transactions;
  }
  return transactions.filter((tx) => (tx.portfolioId || 'pf-dividende') === activePortfolioId);
}

export interface TransactionValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateTransactionInput(input: {
  ticker: string;
  type?: TransactionType;
  quantity: number;
  price: number;
  splitRatio?: number;
  date: string;
  commission: number;
}): TransactionValidationResult {
  const errors: Record<string, string> = {};
  const txType: TransactionType = input.type ?? 'BUY';

  if (!input.ticker || input.ticker.trim().length === 0) {
    errors.ticker = 'Selectează sau introdu un simbol bursier (ex. AAPL).';
  }

  if (txType === 'SPLIT') {
    const ratio = input.splitRatio ?? input.quantity;
    if (!Number.isFinite(ratio) || ratio <= 0) {
      errors.quantity = 'Raportul de scindare trebuie să fie mai mare decât 0 (ex: 4 pentru 4:1).';
    }
    if (!Number.isFinite(input.price) || input.price < 0) {
      errors.price = 'Prețul la scindare nu poate fi negativ (lasă 0).';
    }
  } else if (txType === 'STOCK_DIVIDEND') {
    if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
      errors.quantity = 'Numărul de acțiuni gratuite trebuie să fie mai mare decât 0.';
    }
    if (!Number.isFinite(input.price) || input.price < 0) {
      errors.price = 'Prețul pentru acțiunile gratuite nu poate fi negativ (0 pentru cost 0).';
    }
  } else {
    if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
      errors.quantity = 'Cantitatea trebuie să fie mai mare decât 0.';
    }
    if (!Number.isFinite(input.price) || input.price <= 0) {
      errors.price = 'Prețul trebuie să fie mai mare decât 0.';
    }
  }

  if (!Number.isFinite(input.commission) || input.commission < 0) {
    errors.commission = 'Comisionul nu poate fi negativ.';
  }
  if (!input.date || Number.isNaN(new Date(input.date).getTime())) {
    errors.date = 'Introdu o dată calendaristică validă.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

function buildAllocation(
  items: Array<{ label: string; value: number }>,
  totalValue: number,
): AllocationSlice[] {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item.label, (map.get(item.label) ?? 0) + item.value);
  }
  return Array.from(map.entries())
    .map(([label, value]) => ({
      label,
      value,
      percent: totalValue > 0 ? (value / totalValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Calculează pozițiile curente și sumarul complet al portofoliului din lista de tranzacții.
 * Suportă BUY, SELL, SPLIT (scindări de acțiuni) și STOCK_DIVIDEND (acțiuni gratuite / dividend în acțiuni).
 */
export function calculatePortfolioSummary(
  transactions: Transaction[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
): PortfolioSummary {
  const sortedTx = [...transactions].sort((a, b) => a.date.localeCompare(b.date));

  interface TickerAccumulator {
    ticker: string;
    quantity: number;
    totalCostInTxCurrency: number;
    costBasisDisplay: number;
    costBasisAtSpotDisplay: number;
  }

  const accMap = new Map<string, TickerAccumulator>();

  for (const tx of sortedTx) {
    const ticker = tx.ticker.trim().toUpperCase();
    const company = companiesByTicker[ticker];
    const targetNativeCurrency: CurrencyCode = company ? company.currency : tx.currency;

    const existing = accMap.get(ticker) ?? {
      ticker,
      quantity: 0,
      totalCostInTxCurrency: 0,
      costBasisDisplay: 0,
      costBasisAtSpotDisplay: 0,
    };

    if (tx.type === 'SPLIT') {
      const splitFactor =
        tx.splitRatio && Number.isFinite(tx.splitRatio) && tx.splitRatio > 0
          ? tx.splitRatio
          : tx.quantity;
      if (existing.quantity > 0 && Number.isFinite(splitFactor) && splitFactor > 0) {
        existing.quantity *= splitFactor;
      }
      accMap.set(ticker, existing);
      continue;
    }

    if (tx.type === 'STOCK_DIVIDEND') {
      existing.quantity += Math.max(0, tx.quantity);
      if (tx.commission > 0) {
        existing.totalCostInTxCurrency += convertCurrencyAtDate(
          tx.commission,
          tx.currency,
          targetNativeCurrency,
          tx.date,
        );
        existing.costBasisDisplay += convertCurrencyAtDate(
          tx.commission,
          tx.currency,
          displayCurrency,
          tx.date,
        );
        existing.costBasisAtSpotDisplay += convertCurrencyAtDate(
          tx.commission,
          tx.currency,
          displayCurrency,
        );
      }
      accMap.set(ticker, existing);
      continue;
    }

    const rawTotal = tx.quantity * tx.price + tx.commission;
    const txTotalNative = convertCurrencyAtDate(
      rawTotal,
      tx.currency,
      targetNativeCurrency,
      tx.date,
    );
    const txTotalDisplayHistorical = convertCurrencyAtDate(
      rawTotal,
      tx.currency,
      displayCurrency,
      tx.date,
    );
    const txTotalDisplaySpot = convertCurrencyAtDate(
      rawTotal,
      tx.currency,
      displayCurrency,
    );

    if (tx.type === 'BUY') {
      existing.quantity += tx.quantity;
      existing.totalCostInTxCurrency += txTotalNative;
      existing.costBasisDisplay += txTotalDisplayHistorical;
      existing.costBasisAtSpotDisplay += txTotalDisplaySpot;
    } else if (tx.type === 'SELL') {
      if (existing.quantity > 0) {
        const sellRatio = Math.min(1, tx.quantity / existing.quantity);
        existing.quantity = Math.max(0, existing.quantity - tx.quantity);
        existing.totalCostInTxCurrency *= 1 - sellRatio;
        existing.costBasisDisplay *= 1 - sellRatio;
        existing.costBasisAtSpotDisplay *= 1 - sellRatio;
      }
    }

    accMap.set(ticker, existing);
  }

  const rawPositions: Omit<PortfolioPosition, 'weightPercent'>[] = [];
  let totalValue = 0;
  let totalInvested = 0;
  let totalInvestedAtSpot = 0;
  let estimatedAnnualDividend = 0;

  for (const acc of accMap.values()) {
    if (acc.quantity <= 0.000001) continue;
    const company = companiesByTicker[acc.ticker];
    const nativeCurrency: CurrencyCode = company ? company.currency : 'USD';
    const currentPriceNative = company ? company.currentPrice : acc.totalCostInTxCurrency / acc.quantity;
    const avgBuyPriceNative = acc.totalCostInTxCurrency / acc.quantity;
    const marketValueDisplay = convertCurrency(
      acc.quantity * currentPriceNative,
      nativeCurrency,
      displayCurrency,
    );
    const profitLossDisplay = marketValueDisplay - acc.costBasisDisplay;
    const profitLossPercent =
      acc.costBasisDisplay > 0 ? (profitLossDisplay / acc.costBasisDisplay) * 100 : 0;
    const fxImpactDisplay = acc.costBasisAtSpotDisplay - acc.costBasisDisplay;

    const annualDivPerShare =
      company && company.dividend.paysDividend && company.dividend.annualDividendPerShare
        ? company.dividend.annualDividendPerShare
        : 0;
    const estDivDisplay = convertCurrency(
      acc.quantity * annualDivPerShare,
      nativeCurrency,
      displayCurrency,
    );
    const yieldOnCostPercent =
      acc.costBasisDisplay > 0 ? (estDivDisplay / acc.costBasisDisplay) * 100 : 0;

    totalValue += marketValueDisplay;
    totalInvested += acc.costBasisDisplay;
    totalInvestedAtSpot += acc.costBasisAtSpotDisplay;
    estimatedAnnualDividend += estDivDisplay;

    rawPositions.push({
      ticker: acc.ticker,
      companyName: company ? company.name : acc.ticker,
      assetType: company?.assetType ?? 'Acțiune',
      sector: company ? company.sector : 'Alt sector',
      country: company ? company.country : 'Internațional',
      nativeCurrency,
      quantity: acc.quantity,
      avgBuyPriceNative,
      currentPriceNative,
      costBasisDisplay: acc.costBasisDisplay,
      costBasisAtSpotDisplay: acc.costBasisAtSpotDisplay,
      fxImpactDisplay,
      marketValueDisplay,
      profitLossDisplay,
      profitLossPercent,
      estimatedAnnualDividendDisplay: estDivDisplay,
      yieldOnCostPercent,
    });
  }

  const positions: PortfolioPosition[] = rawPositions
    .map((p) => ({
      ...p,
      weightPercent: totalValue > 0 ? (p.marketValueDisplay / totalValue) * 100 : 0,
    }))
    .sort((a, b) => b.marketValueDisplay - a.marketValueDisplay);

  const totalProfitLoss = totalValue - totalInvested;
  const totalProfitLossPercent = totalInvested > 0 ? (totalProfitLoss / totalInvested) * 100 : 0;
  const totalFxImpactDisplay = totalInvestedAtSpot - totalInvested;
  const portfolioDividendYield =
    totalValue > 0 ? (estimatedAnnualDividend / totalValue) * 100 : 0;
  const portfolioYieldOnCost =
    totalInvested > 0 ? (estimatedAnnualDividend / totalInvested) * 100 : 0;

  const byCompany = buildAllocation(
    positions.map((p) => ({ label: p.ticker, value: p.marketValueDisplay })),
    totalValue,
  );
  const bySector = buildAllocation(
    positions.map((p) => ({ label: p.sector, value: p.marketValueDisplay })),
    totalValue,
  );
  const byCountry = buildAllocation(
    positions.map((p) => ({ label: p.country, value: p.marketValueDisplay })),
    totalValue,
  );
  const byCurrency = buildAllocation(
    positions.map((p) => ({ label: p.nativeCurrency, value: p.marketValueDisplay })),
    totalValue,
  );
  const byAssetType = buildAllocation(
    positions.map((p) => ({
      label: (p.assetType ?? 'Acțiune') === 'ETF' ? 'ETF-uri' : 'Acțiuni individuale',
      value: p.marketValueDisplay,
    })),
    totalValue,
  );

  const history = buildPortfolioHistory(sortedTx, companiesByTicker, displayCurrency, totalValue, totalInvested);

  return {
    displayCurrency,
    totalValue,
    totalInvested,
    totalInvestedAtSpot,
    totalFxImpactDisplay,
    totalProfitLoss,
    totalProfitLossPercent,
    estimatedAnnualDividend,
    portfolioDividendYield,
    portfolioYieldOnCost,
    positions,
    byCompany,
    bySector,
    byCountry,
    byCurrency,
    byAssetType,
    history,
  };
}

function buildPortfolioHistory(
  sortedTx: Transaction[],
  companiesByTicker: Record<string, CompanyProfile>,
  displayCurrency: CurrencyCode,
  finalValue: number,
  finalInvested: number,
): PortfolioHistoryPoint[] {
  if (sortedTx.length === 0) return [];

  // Folosim ultimele 12 puncte lunare (1A) din seriile istorice pentru a reconstrui evoluția portofoliului
  const monthsCount = 12;
  const baseDate = new Date('2026-12-01T00:00:00Z');
  const points: PortfolioHistoryPoint[] = [];

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(baseDate);
    d.setUTCMonth(d.getUTCMonth() - i);
    const isoDate = d.toISOString().slice(0, 10);

    let investedSoFar = 0;
    const holdingsAtDate = new Map<string, number>();

    for (const tx of sortedTx) {
      if (tx.date <= isoDate) {
        const ticker = tx.ticker.trim().toUpperCase();
        if (tx.type === 'SPLIT') {
          const factor = tx.splitRatio && tx.splitRatio > 0 ? tx.splitRatio : tx.quantity;
          const prevQty = holdingsAtDate.get(ticker) ?? 0;
          if (prevQty > 0 && factor > 0) {
            holdingsAtDate.set(ticker, prevQty * factor);
          }
        } else if (tx.type === 'STOCK_DIVIDEND') {
          holdingsAtDate.set(ticker, (holdingsAtDate.get(ticker) ?? 0) + tx.quantity);
          if (tx.commission > 0) {
            investedSoFar += convertCurrencyAtDate(tx.commission, tx.currency, displayCurrency, tx.date);
          }
        } else if (tx.type === 'BUY') {
          const txDisplay = convertCurrencyAtDate(
            tx.quantity * tx.price + tx.commission,
            tx.currency,
            displayCurrency,
            tx.date,
          );
          investedSoFar += txDisplay;
          holdingsAtDate.set(ticker, (holdingsAtDate.get(ticker) ?? 0) + tx.quantity);
        } else {
          const prevQty = holdingsAtDate.get(ticker) ?? 0;
          const ratio = prevQty > 0 ? Math.min(1, tx.quantity / prevQty) : 0;
          investedSoFar = Math.max(0, investedSoFar * (1 - ratio * 0.5));
          holdingsAtDate.set(ticker, Math.max(0, prevQty - tx.quantity));
        }
      }
    }

    let marketValAtDate = 0;
    for (const [ticker, qty] of holdingsAtDate.entries()) {
      if (qty <= 0) continue;
      const comp = companiesByTicker[ticker];
      if (!comp) continue;
      const series = comp.priceHistory['1A'];
      const nearest = findNearestPrice(series, isoDate, comp.currentPrice);
      marketValAtDate += convertCurrencyAtDate(qty * nearest, comp.currency, displayCurrency, isoDate);
    }

    if (i === 0) {
      marketValAtDate = finalValue;
      investedSoFar = finalInvested;
    }

    if (investedSoFar > 0 || marketValAtDate > 0 || points.length > 0) {
      points.push({
        date: isoDate,
        value: Number(marketValAtDate.toFixed(2)),
        invested: Number(investedSoFar.toFixed(2)),
      });
    }
  }

  return points;
}

function findNearestPrice(
  series: Array<{ date: string; close: number }>,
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
  return chosen;
}

function countThresholdBreaches(
  summary: PortfolioSummary,
  thresholds: ConcentrationThresholds,
): { count: number; labels: string[] } {
  const labels: string[] = [];
  for (const c of summary.byCompany) {
    if (c.percent > thresholds.maxCompanyPercent) {
      labels.push(`Companie ${c.label}: ${c.percent.toFixed(1)}% (> ${thresholds.maxCompanyPercent}%)`);
    }
  }
  for (const s of summary.bySector) {
    if (s.percent > thresholds.maxSectorPercent) {
      labels.push(`Sector ${s.label}: ${s.percent.toFixed(1)}% (> ${thresholds.maxSectorPercent}%)`);
    }
  }
  for (const ct of summary.byCountry) {
    if (ct.percent > thresholds.maxCountryPercent) {
      labels.push(`Țară ${ct.label}: ${ct.percent.toFixed(1)}% (> ${thresholds.maxCountryPercent}%)`);
    }
  }
  return { count: labels.length, labels };
}

function computeNetPortfolioDividend(
  summary: PortfolioSummary,
  companiesByTicker: Record<string, CompanyProfile>,
  taxConfig: DividendTaxConfig,
  commissionPercent: number,
): { gross: number; net: number } {
  let gross = 0;
  let net = 0;
  const commRate = Math.max(0, Math.min(20, commissionPercent)) / 100;
  for (const pos of summary.positions) {
    if (pos.estimatedAnnualDividendDisplay <= 0) continue;
    const comp = companiesByTicker[pos.ticker];
    const country = comp?.country ?? pos.country;
    const taxRes = calculateNetDividend(pos.estimatedAnnualDividendDisplay, country, taxConfig);
    const afterTaxAndFee = Math.max(0, taxRes.netAmount * (1 - commRate));
    gross += taxRes.grossAmount;
    net += afterTaxAndFee;
  }
  return {
    gross: Number(gross.toFixed(2)),
    net: Number(net.toFixed(2)),
  };
}

/**
 * Simulator „Ce-ar fi dacă adaug X?”:
 * Evaluează impactul unei achiziții ipotetice asupra venitului anual/lunar din dividende,
 * randamentului, Yield on Cost, progresului spre obiectiv și avertismentelor de concentrare.
 */
export function simulateWhatIfAddPosition(params: {
  transactions: Transaction[];
  companiesByTicker: Record<string, CompanyProfile>;
  displayCurrency: CurrencyCode;
  ticker: string;
  addedShares: number;
  taxConfig?: DividendTaxConfig;
  commissionPercent?: number;
  monthlyIncomeGoalNet?: number;
  goalCurrency?: CurrencyCode;
  thresholds?: ConcentrationThresholds;
}): WhatIfAddResult | null {
  const ticker = params.ticker.trim().toUpperCase();
  const company = params.companiesByTicker[ticker];
  if (!company) return null;

  const shares = Math.max(0, Number.isFinite(params.addedShares) ? params.addedShares : 0);
  const taxConfig = params.taxConfig ?? DEFAULT_DIVIDEND_TAX_CONFIG;
  const commissionPercent = params.commissionPercent ?? 0;
  const thresholds = params.thresholds ?? {
    maxCompanyPercent: 25,
    maxSectorPercent: 35,
    maxCountryPercent: 60,
  };

  const beforeSummary = calculatePortfolioSummary(
    params.transactions,
    params.companiesByTicker,
    params.displayCurrency,
  );
  const beforeDiv = computeNetPortfolioDividend(
    beforeSummary,
    params.companiesByTicker,
    taxConfig,
    commissionPercent,
  );
  const beforeBreaches = countThresholdBreaches(beforeSummary, thresholds);

  const syntheticTx: Transaction = {
    id: 'whatif-sim-tx',
    ticker: company.ticker,
    type: 'BUY',
    quantity: shares,
    price: company.currentPrice,
    date: new Date().toISOString().slice(0, 10),
    commission: 0,
    currency: company.currency,
  };

  const afterTransactions =
    shares > 0 ? [...params.transactions, syntheticTx] : params.transactions;
  const afterSummary = calculatePortfolioSummary(
    afterTransactions,
    params.companiesByTicker,
    params.displayCurrency,
  );
  const afterDiv = computeNetPortfolioDividend(
    afterSummary,
    params.companiesByTicker,
    taxConfig,
    commissionPercent,
  );
  const afterBreaches = countThresholdBreaches(afterSummary, thresholds);

  const addedCostDisplay = convertCurrency(
    shares * company.currentPrice,
    company.currency,
    params.displayCurrency,
  );

  const goalTarget = params.monthlyIncomeGoalNet ?? 0;
  const goalCurrency = params.goalCurrency ?? params.displayCurrency;
  const beforeMonthlyGoalCurr = convertCurrency(
    beforeDiv.net / 12,
    params.displayCurrency,
    goalCurrency,
  );
  const afterMonthlyGoalCurr = convertCurrency(
    afterDiv.net / 12,
    params.displayCurrency,
    goalCurrency,
  );

  const beforeProgress =
    goalTarget > 0 ? Math.min(100, Number(((beforeMonthlyGoalCurr / goalTarget) * 100).toFixed(1))) : null;
  const afterProgress =
    goalTarget > 0 ? Math.min(100, Number(((afterMonthlyGoalCurr / goalTarget) * 100).toFixed(1))) : null;

  const newOrWorsenedWarnings = afterBreaches.labels.filter(
    (lbl) => !beforeBreaches.labels.includes(lbl),
  );

  return {
    ticker: company.ticker,
    companyName: company.name,
    addedShares: Number(shares.toFixed(4)),
    addedCostDisplay: Number(addedCostDisplay.toFixed(2)),
    before: {
      totalValue: Number(beforeSummary.totalValue.toFixed(2)),
      annualGrossDividend: beforeDiv.gross,
      annualNetDividend: beforeDiv.net,
      monthlyNetDividend: Number((beforeDiv.net / 12).toFixed(2)),
      currentYieldPercent: Number(beforeSummary.portfolioDividendYield.toFixed(2)),
      yieldOnCostPercent: Number((beforeSummary.portfolioYieldOnCost ?? 0).toFixed(2)),
      goalProgressPercent: beforeProgress,
      breachesCount: beforeBreaches.count,
    },
    after: {
      totalValue: Number(afterSummary.totalValue.toFixed(2)),
      annualGrossDividend: afterDiv.gross,
      annualNetDividend: afterDiv.net,
      monthlyNetDividend: Number((afterDiv.net / 12).toFixed(2)),
      currentYieldPercent: Number(afterSummary.portfolioDividendYield.toFixed(2)),
      yieldOnCostPercent: Number((afterSummary.portfolioYieldOnCost ?? 0).toFixed(2)),
      goalProgressPercent: afterProgress,
      breachesCount: afterBreaches.count,
      bySector: afterSummary.bySector,
      byCountry: afterSummary.byCountry,
      byCurrency: afterSummary.byCurrency ?? [],
      byAssetType: afterSummary.byAssetType ?? [],
      newOrWorsenedWarnings,
    },
  };
}
