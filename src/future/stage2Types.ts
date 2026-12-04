/**
 * ETAPA 2 — Pregătire structură și contracte TypeScript (NEIMPLEMENTAT ÎN MVP).
 * Aceste interfețe definesc arhitectura extensibilă pentru modulele planificate în Etapa 2:
 * screener de acțiuni, alerte de preț/dividende, import CSV din broker, backtesting,
 * optimizare Markowitz, analiză de scenarii, știri cu rezumat AI, comparare companii și export PDF.
 */

import type { CurrencyCode, FundamentalMetrics } from '../types/finance';

export interface ScreenerCriteria {
  minMarketCapBillions?: number;
  maxPe?: number;
  minRoicPercent?: number;
  minDividendYieldPercent?: number;
  maxDebtToEquity?: number;
  sectors?: string[];
  countries?: string[];
}

export interface PriceOrDividendAlert {
  id: string;
  ticker: string;
  condition: 'PRICE_ABOVE' | 'PRICE_BELOW' | 'YIELD_ABOVE' | 'EX_DIVIDEND_APPROACHING';
  threshold: number;
  channel: 'IN_APP' | 'EMAIL';
  active: boolean;
  createdAt: string;
}

export interface BrokerCsvImportMapping {
  brokerName: 'Interactive Brokers' | 'Trading 212' | 'XTB' | 'TradeVille' | 'Generic CSV';
  delimiter: ',' | ';';
  columnMap: {
    ticker: string;
    date: string;
    quantity: string;
    price: string;
    commission: string;
    currency: string;
  };
}

export interface BacktestConfig {
  tickers: string[];
  weights: Record<string, number>;
  startDate: string;
  endDate: string;
  initialCapital: number;
  rebalanceFrequency: 'NONE' | 'QUARTERLY' | 'ANNUAL';
  reinvestDividends: boolean;
}

export interface MarkowitzOptimizationRequest {
  tickers: string[];
  targetObjective: 'MAX_SHARPE' | 'MIN_VOLATILITY' | 'TARGET_RETURN';
  targetAnnualReturn?: number;
  riskFreeRatePercent: number;
  allowShortSelling: false;
}

export interface StressScenarioConfig {
  name: string;
  equityMarketShockPercent: number;
  interestRateDeltaBps: number;
  fxShockPercentByCurrency: Partial<Record<CurrencyCode, number>>;
}

export interface AiNewsDigest {
  ticker: string;
  headline: string;
  publishedAt: string;
  sourceName: string;
  aiSummaryRo: string;
  sentiment: 'POZITIV' | 'NEUTRU' | 'NEGATIV';
}

export interface CompanyComparisonMatrix {
  tickers: string[];
  metrics: Array<keyof FundamentalMetrics>;
  currency: CurrencyCode;
}

export interface PdfReportExportOptions {
  includePortfolioSummary: boolean;
  includeDividendCalendar: boolean;
  includeTaxEstimate: boolean;
  periodLabel: string;
}
