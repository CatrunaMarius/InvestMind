/**
 * Tipuri fundamentale InvestMind (Etapa 1 - MVP)
 * Structurate astfel încât să fie 100% compatibile cu un backend viitor FastAPI + yfinance.
 */

export type CurrencyCode = 'USD' | 'EUR' | 'RON';

export type TransactionType = 'BUY' | 'SELL' | 'SPLIT' | 'STOCK_DIVIDEND';

export type AssetType = 'Acțiune' | 'ETF';

export interface PortfolioAccount {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  portfolioId?: string;
  ticker: string;
  type: TransactionType;
  quantity: number;
  price: number;
  splitRatio?: number; // ex: 2 pentru scindare 2:1 (opțional, aplicat la type === 'SPLIT')
  date: string; // YYYY-MM-DD
  commission: number;
  currency: CurrencyCode;
  notes?: string;
}

export type TimeframeKey = '1L' | '6L' | '1A' | '5A' | 'MAX';

export interface PricePoint {
  date: string;
  close: number;
}

export interface AnnualFinancialRow {
  year: number;
  revenue: number | null; // în milioane monedă companie
  netIncome: number | null; // în milioane
  freeCashFlow: number | null; // în milioane
}

export interface FundamentalMetrics {
  pe: number | null;
  pb: number | null;
  ps: number | null;
  peg: number | null;
  evToEbitda: number | null;
  roe: number | null; // procent ex: 24.5 înseamnă 24.5%
  roic: number | null; // procent
  netMargin: number | null; // procent
  debtToEquity: number | null; // raport ex: 1.45
  freeCashFlow: number | null; // în miliarde
}

export interface DividendPaymentRecord {
  exDate: string; // YYYY-MM-DD
  payDate: string; // YYYY-MM-DD
  amountPerShare: number;
  currency: CurrencyCode;
}

export interface DividendInfo {
  paysDividend: boolean;
  yieldPercent: number | null; // ex: 2.85 (%)
  annualDividendPerShare: number | null;
  payoutRatio: number | null; // % din profit
  fcfPayoutRatio: number | null; // % din FCF
  cagr5Y: number | null; // creștere anualizată pe 5 ani (%)
  consecutiveGrowthYears: number | null;
  frequency: 'Trimestrial' | 'Anual' | 'Semestrial' | 'Lunar' | null;
  nextExDate: string | null;
  nextPayDate: string | null;
  paymentMonths: number[]; // ex: [2, 5, 8, 11] (1-12)
  history: DividendPaymentRecord[];
}

export interface CompanyProfile {
  ticker: string;
  name: string;
  assetType?: AssetType;
  exchange: string;
  sector: string;
  industry?: string;
  country: string;
  currency: CurrencyCode;
  descriptionRo: string;
  currentPrice: number;
  previousClose: number;
  marketCapBillions: number | null;
  week52Low: number | null;
  week52High: number | null;
  nextEarningsDate?: string | null; // YYYY-MM-DD sau null dacă indisponibil
  fundamentals: FundamentalMetrics;
  financials: AnnualFinancialRow[];
  dividend: DividendInfo;
  priceHistory: Record<TimeframeKey, PricePoint[]>;
  source: string;
  lastUpdated: string; // ISO string
}

export interface PortfolioPosition {
  ticker: string;
  companyName: string;
  assetType?: AssetType;
  sector: string;
  country: string;
  nativeCurrency: CurrencyCode;
  quantity: number;
  avgBuyPriceNative: number;
  currentPriceNative: number;
  costBasisDisplay: number;
  costBasisAtSpotDisplay?: number;
  fxImpactDisplay?: number;
  marketValueDisplay: number;
  profitLossDisplay: number;
  profitLossPercent: number;
  weightPercent: number;
  estimatedAnnualDividendDisplay: number;
  yieldOnCostPercent?: number;
}

export interface AllocationSlice {
  label: string;
  value: number;
  percent: number;
}

export interface PortfolioHistoryPoint {
  date: string;
  value: number;
  invested: number;
}

export interface PortfolioSummary {
  displayCurrency: CurrencyCode;
  totalValue: number;
  totalInvested: number;
  totalInvestedAtSpot?: number;
  totalFxImpactDisplay?: number;
  totalProfitLoss: number;
  totalProfitLossPercent: number;
  estimatedAnnualDividend: number;
  portfolioDividendYield: number;
  portfolioYieldOnCost?: number;
  positions: PortfolioPosition[];
  byCompany: AllocationSlice[];
  bySector: AllocationSlice[];
  byCountry: AllocationSlice[];
  byCurrency?: AllocationSlice[];
  byAssetType?: AllocationSlice[];
  history: PortfolioHistoryPoint[];
}

export interface DividendSafetyFactor {
  id: string;
  label: string;
  valueDisplay: string;
  score: number; // 0 - maxScore
  maxScore: number;
  status: 'puternic' | 'moderat' | 'atentie' | 'indisponibil';
  explanation: string;
}

export interface DividendSafetyAssessment {
  available: boolean;
  totalScore: number | null; // 0 - 100
  verdict: string;
  factors: DividendSafetyFactor[];
}

export interface CalendarDividendEvent {
  monthIndex: number; // 1-12
  monthName: string;
  ticker: string;
  companyName: string;
  country?: string;
  estimatedAmountDisplay: number; // valoare brută (compatibilitate MVP)
  netAmountDisplay?: number; // valoare netă după impozite
  taxRatePercent?: number;
  payDateEstimate: string;
}

export interface DividendTaxRule {
  country: string;
  withholdingTaxPercent: number; // reținere la sursă (%)
  romaniaTaxPercent: number; // impozit suplimentar în România (%)
}

export type DividendTaxConfig = Record<string, DividendTaxRule>;

export interface DividendCutRiskSignal {
  id: 'earnings-payout' | 'fcf-payout' | 'debt' | 'revenue-trend';
  label: string;
  valueDisplay: string;
  severity: 'scazut' | 'moderat' | 'ridicat' | 'indisponibil';
  explanation: string;
}

export interface DividendCutRiskAssessment {
  available: boolean;
  riskLevel: 'fara_dividende' | 'scazut' | 'moderat' | 'ridicat';
  riskLabel: string;
  summary: string;
  signals: DividendCutRiskSignal[];
}

export type DividendClassificationId =
  | 'dividend_king'
  | 'dividend_aristocrat'
  | 'dividend_growth'
  | 'high_yield'
  | 'yield_trap'
  | 'no_dividend';

export interface DividendClassification {
  id: DividendClassificationId;
  label: string;
  secondaryStyle: 'Creștere' | 'Randament mare' | 'Mixt' | 'Reinvestire';
  reason: string;
  criteriaMet: string[];
}

export interface PassiveIncomeGoalInput {
  monthlyNetTarget: number;
  goalCurrency: CurrencyCode;
  assumedYieldPercent: number;
  effectiveTaxPercent: number;
  currentPortfolioValueDisplay: number;
  currentPortfolioCurrency: CurrencyCode;
  currentAnnualNetDividendDisplay: number;
}

export interface PassiveIncomeGoalScenario {
  yieldPercent: number;
  requiredCapital: number;
}

export interface PassiveIncomeGoalResult {
  monthlyNetTarget: number;
  annualNetTarget: number;
  annualGrossTarget: number;
  requiredCapital: number;
  currentPortfolioInGoalCurrency: number;
  currentMonthlyNetInGoalCurrency: number;
  progressPercent: number;
  additionalCapitalNeeded: number;
  requiredYieldOnCurrentCapital: number | null;
  scenarios: PassiveIncomeGoalScenario[];
}

export interface DripYearRow {
  year: number;
  withoutDripValue: number;
  withDripValue: number;
  annualDividendWithDrip: number;
  totalShares: number;
  totalContributed: number;
}

export interface IndicatorGuide {
  key: keyof FundamentalMetrics;
  label: string;
  unit: string;
  meaning: string;
  interpretation: string;
  goodValues: string;
  sectorDependency: string;
}

export type LessonLevel = 'Începător' | 'Intermediar' | 'Avansat';

export interface LessonQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface EducationalLesson {
  id: string;
  order: number;
  title: string;
  level: LessonLevel;
  durationMinutes: number;
  summary: string;
  explanationParagraphs: string[];
  numericExampleTitle: string;
  numericExampleSteps: string[];
  keyTakeaway: string;
  quiz: LessonQuizQuestion;
}

export type AppTab =
  | 'portfolio'
  | 'analytics'
  | 'economy'
  | 'journal'
  | 'company'
  | 'screener'
  | 'watchlist'
  | 'dividends'
  | 'alerts'
  | 'glossary'
  | 'learn'
  | 'about';

export type PriceAlertCondition =
  | 'BELOW'
  | 'ABOVE'
  | 'DAILY_CHANGE'
  | 'DIVIDEND_ANNOUNCED'
  | 'EARNINGS_UPCOMING'
  | 'ALLOCATION_DRIFT';

export interface PriceAlert {
  id: string;
  ticker: string;
  condition: PriceAlertCondition;
  targetPrice: number; // Preț (BELOW/ABOVE), % (DAILY_CHANGE/ALLOCATION_DRIFT), sau zile (DIVIDEND_ANNOUNCED/EARNINGS_UPCOMING)
  currency: CurrencyCode;
  active: boolean;
  note?: string;
  createdAt: string; // ISO string
  acknowledgedAt?: string | null;
}

export interface EvaluatedPriceAlert {
  alert: PriceAlert;
  companyName: string;
  currentPriceInAlertCurrency: number | null;
  isTriggered: boolean;
  isUnreadNotification: boolean;
  distancePercent: number | null;
  triggerSummaryRo?: string;
  currentMetricDisplay?: string;
}

export interface WatchlistItem {
  id: string;
  ticker: string;
  targetPrice: number | null;
  targetCurrency: CurrencyCode;
  notes: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export type BrokerId =
  | 'xtb'
  | 'trading212'
  | 'ibkr'
  | 'tradeville'
  | 'revolut'
  | 'generic';

export interface ImportColumnMapping {
  date: string;
  ticker: string;
  type: string;
  quantity: string;
  price: string;
  commission: string;
  currency: string;
  notes: string;
}

export interface ImportedTransactionCandidate {
  rowIndex: number;
  rawRow: Record<string, string>;
  transaction: Transaction | null;
  error: string | null;
  isDuplicate: boolean;
  duplicateReason: string | null;
  selected: boolean;
}

export interface ScreenerFilters {
  search: string;
  sector: string;
  country: string;
  peMin: string;
  peMax: string;
  dividendYieldMin: string;
  revenueGrowthMin: string;
  debtToEquityMax: string;
  onlyDividendPayers: boolean;
  onlyWatchlist: boolean;
  assetType?: 'ALL' | 'Acțiune' | 'ETF';
  minGrowthYears?: string;
  maxPayoutRatio?: string;
  dividendChangeStatus?: 'ALL' | 'crescut' | 'taiat_suspendat';
}

export type BenchmarkId = 'SP500' | 'MSCI_WORLD' | 'BET';

export interface BenchmarkDefinition {
  id: BenchmarkId;
  name: string;
  ticker: string;
  currency: CurrencyCode;
  descriptionRo: string;
  source: string;
  lastUpdated: string;
  history1Y: PricePoint[];
}

export interface ConcentrationThresholds {
  maxCompanyPercent: number;
  maxSectorPercent: number;
  maxCountryPercent: number;
}

export interface ConcentrationBreach {
  dimension: 'Companie' | 'Sector' | 'Țară';
  label: string;
  actualPercent: number;
  thresholdPercent: number;
  excessPercent: number;
}

export interface ReturnMetrics {
  totalReturnPercent: number;
  totalReturnValue: number;
  cagrPercent: number | null;
  twrPercent: number | null;
  xirrPercent: number | null;
  yearsSpan: number;
}

export interface RiskMetrics {
  volatilityPercent: number | null;
  maxDrawdownPercent: number | null;
  maxDrawdownPeriod: string | null;
  beta: number | null;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  var95Percent: number | null;
  var95Value: number | null;
  riskFreeRatePercent: number;
}

export interface CorrelationMatrix {
  tickers: string[];
  matrix: number[][];
}

export interface BenchmarkComparisonPoint {
  date: string;
  portfolioIndex: number; // Base 100
  benchmarkIndex: number; // Base 100
  portfolioReturnPercent: number;
  benchmarkReturnPercent: number;
}

export interface RebalanceRow {
  ticker: string;
  companyName: string;
  currentValue: number;
  currentWeightPercent: number;
  targetWeightPercent: number;
  targetValue: number;
  deltaValue: number;
  estimatedShares: number;
  action: 'BUY' | 'SELL' | 'HOLD';
}

export interface MonteCarloYearPoint {
  year: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  contributed: number;
}

export interface MonteCarloSummary {
  years: number;
  simulations: number;
  expectedReturnPercent: number;
  volatilityPercent: number;
  monthlyContribution: number;
  points: MonteCarloYearPoint[];
  finalP10: number;
  finalP50: number;
  finalP90: number;
  totalContributed: number;
}

export interface AnalyticsGuide {
  id: string;
  label: string;
  category: 'Randament' | 'Risc' | 'Diversificare' | 'Simulare';
  formulaSummary: string;
  meaning: string;
  interpretation: string;
  numericExampleTitle: string;
  numericExampleSteps: string[];
  caveat: string;
}

export interface CompanyNewsItem {
  id: string;
  ticker: string;
  title: string;
  summary: string;
  publisher: string;
  publishedAt: string; // ISO date or datetime
  sentiment: 'pozitiv' | 'neutru' | 'negativ';
  source: string;
  url?: string;
  aiSummary?: string;
  aiKeyTakeaway?: string;
}

export type InvestmentThesisStatus = 'activa' | 'necesita_atentie' | 'posibil_invalidata';

export interface InvestmentThesisBaseline {
  price: number | null;
  currency: CurrencyCode;
  pe: number | null;
  netMargin: number | null;
  debtToEquity: number | null;
  dividendYield: number | null;
  latestRevenue: number | null;
  capturedAt: string;
}

export interface InvestmentThesis {
  id: string;
  ticker: string;
  title: string;
  buyReason: string;
  invalidationCriteria: string;
  targetHorizon: string;
  createdAt: string;
  baselineSnapshot: InvestmentThesisBaseline;
  lastCheckedAt?: string | null;
  lastStatus?: InvestmentThesisStatus;
  lastCheckSummary?: string | null;
}

export interface PreBuyChecklistItem {
  id: string;
  label: string;
  category: 'Afacere' | 'Financiar' | 'Evaluare' | 'Dividende' | 'Portofoliu' | 'Riscuri';
  status: 'trecut' | 'atentie' | 'esuat' | 'indisponibil';
  factValue: string;
  explanation: string;
  source: string;
  asOf: string;
  userConfirmed?: boolean;
}

export interface PreBuyChecklistResult {
  ticker: string;
  companyName: string;
  generatedAt: string;
  passedCount: number;
  attentionCount: number;
  failedCount: number;
  unavailableCount: number;
  items: PreBuyChecklistItem[];
}

export type DecisionEmotion =
  | 'calm_analitic'
  | 'incredere_ridicata'
  | 'fomo'
  | 'panica'
  | 'lacomie'
  | 'indoiala'
  | 'neutru';

export interface DecisionJournalEntry {
  transactionId: string;
  reason: string;
  targetPrice: number | null;
  targetCurrency: CurrencyCode;
  risks: string;
  emotion: DecisionEmotion;
  updatedAt: string; // ISO string
}

export type BehavioralPatternType =
  | 'panic_selling'
  | 'fomo_chasing'
  | 'overconfidence'
  | 'disciplined_patience';

export interface DecisionHorizonCheckpoint {
  months: 3 | 6 | 12;
  targetDate: string; // YYYY-MM-DD
  reached: boolean;
  actualPrice: number | null;
  priceReturnPercent: number | null; // variația prețului față de prețul tranzacției
  decisionEdgePercent: number | null; // pentru BUY = +priceReturn, pentru SELL = -priceReturn (ce am evitat/câștigat vs păstrare)
  targetProgressPercent: number | null; // progres spre prețul țintă
  outcomeStatus: 'confirmat' | 'neutru' | 'infirmat' | 'in_asteptare';
  noteRo: string;
}

export interface DecisionReview {
  transaction: Transaction;
  companyName: string;
  entry: DecisionJournalEntry | null;
  currentPrice: number | null;
  returnSinceTradePercent: number | null;
  targetUpsideExpectedPercent: number | null;
  targetHitOrExceeded: boolean | null;
  checkpoints: DecisionHorizonCheckpoint[];
  detectedPatterns: BehavioralPatternType[];
}

export interface BehavioralPatternInsight {
  id: string;
  type: BehavioralPatternType;
  title: string;
  severity: 'ridicat' | 'moderat' | 'pozitiv';
  count: number;
  affectedTickers: string[];
  evidenceRo: string[];
  recommendationRo: string;
}

export interface EmotionPerformanceStat {
  emotion: DecisionEmotion;
  label: string;
  count: number;
  buyCount: number;
  sellCount: number;
  avgDecisionReturnPercent: number | null;
  winRatePercent: number | null;
}

export interface DecisionJournalSummary {
  totalTransactions: number;
  documentedCount: number;
  documentationRatePercent: number;
  evaluatedCheckpointsCount: number;
  confirmedCheckpointsCount: number;
  thesisAccuracyPercent: number | null;
  avgCalmReturnPercent: number | null;
  avgEmotionalReturnPercent: number | null;
  bestEmotion: EmotionPerformanceStat | null;
  patterns: BehavioralPatternInsight[];
  emotionStats: EmotionPerformanceStat[];
  reviews: DecisionReview[];
}

export type ExplanationCategory =
  | 'Evaluare'
  | 'Profitabilitate & Bilanț'
  | 'Dividende'
  | 'Portofoliu & Risc'
  | 'Macroeconomie & Grafice';

export interface ExplanationVariable {
  symbol: string;
  meaning: string;
}

export interface ExplanationExampleBlock {
  title: string;
  companyLabel: string;
  isPortfolioCompany: boolean;
  inputs: string[];
  calculationSteps: string[];
  resultText: string;
  takeaway: string;
}

export interface ExplanationInterpretation {
  low: string;
  medium: string;
  high: string;
  sectorNote: string;
  sectorDifferences: Record<string, string>;
}

export interface ExplanationComparisonBlock {
  companyLabel: string;
  companyValueText: string;
  sectorLabel: string;
  sectorAverageText: string;
  historicalLabel: string;
  historicalRangeText: string;
  summaryNote: string;
}

export interface ExplanationDefinition {
  id: string;
  term: string;
  shortName: string;
  category: ExplanationCategory;
  unit: string;
  fundamentalKey?: keyof FundamentalMetrics;
  whatIs: string;
  formula: string;
  variables: ExplanationVariable[];
  genericExample: {
    title: string;
    inputs: string[];
    calculationSteps: string[];
    resultText: string;
    takeaway: string;
  };
  interpretation: ExplanationInterpretation;
  trapsAndLimits: string[];
  relatedIds: string[];
  sectorBenchmarks: Record<string, string> & { default: string };
  historicalNorm5Y10Y: string;
}

export interface ResolvedExplanation {
  definition: ExplanationDefinition;
  currentValueText?: string;
  activeCompany: CompanyProfile | null;
  example: ExplanationExampleBlock;
  comparison: ExplanationComparisonBlock;
  relatedDefinitions: Array<{ id: string; term: string; shortName: string }>;
  simplerAiPrompt: string;
  detailedAiPrompt: string;
}

export type MacroIndicatorCategory =
  | 'inflation_rates'
  | 'yield_credit'
  | 'growth_labor'
  | 'fx_commodities'
  | 'market_valuation';

export type MacroSourceId = 'FRED' | 'BCE' | 'Eurostat' | 'BNR' | 'INS';

export type MacroDataProviderId = 'reference' | 'official_live';

export interface MacroHistoryPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

export interface MacroIndicator {
  id: string;
  nameRo: string;
  shortName: string;
  region: 'SUA' | 'Zona Euro' | 'România' | 'Global';
  category: MacroIndicatorCategory;
  unit: string;
  decimals: number;
  latestValue: number;
  previousValue: number;
  favorableDirection: 'up' | 'down' | 'neutral';
  source: string;
  sourceId: MacroSourceId;
  seriesCode: string;
  publishedAt: string; // YYYY-MM-DD
  periodLabel: string;
  explanationId: string;
  summaryRo: string;
  history: MacroHistoryPoint[];
  isLiveFetched?: boolean;
}

export interface EconomicCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  region: 'SUA' | 'Zona Euro' | 'România';
  category: 'Dobânzi' | 'Inflație' | 'PIB & Creștere' | 'Piața muncii';
  title: string;
  importance: 'ridicata' | 'medie' | 'scazuta';
  source: string;
  previousValue?: string;
  forecastOrFocus?: string;
  whyItMattersRo: string;
}

export interface MacroSourceStatus {
  sourceId: MacroSourceId;
  name: string;
  status: 'live' | 'referinta' | 'indisponibil';
  lastDate: string;
  note: string;
}

export interface MacroSnapshot {
  providerId: MacroDataProviderId;
  providerLabel: string;
  fetchedAt: string;
  fromCache: boolean;
  sourceStatuses: MacroSourceStatus[];
  indicators: MacroIndicator[];
  calendar: EconomicCalendarEvent[];
}

export type EconomicCyclePhase = 'expansiune' | 'incetinire' | 'recesiune' | 'recuperare';

export interface MacroCycleRuleCheck {
  id: string;
  ruleName: string;
  indicatorId: string;
  indicatorLabel: string;
  observedValueText: string;
  thresholdText: string;
  verdict: 'favorabil' | 'neutru' | 'avertisment';
  pointsImpact: number;
  explanationRo: string;
}

export interface MacroSignalAssessment {
  id: 'recession_risk' | 'inflation_pressure' | 'financial_conditions';
  title: string;
  levelLabel: string;
  severity: 'scazut' | 'moderat' | 'ridicat';
  score: number; // 0 - 100
  summaryRo: string;
  drivers: string[];
}

export interface EconomicCycleAssessment {
  phase: EconomicCyclePhase;
  phaseLabel: string;
  compositeScore: number; // -100 .. +100
  confidenceLabel: string;
  summaryRo: string;
  methodologyNote: string;
  rules: MacroCycleRuleCheck[];
  signals: MacroSignalAssessment[];
}

export interface PortfolioSensitivityBucket {
  id: 'cyclical_vs_defensive' | 'interest_rates' | 'inflation' | 'fx_currency';
  title: string;
  exposureLevel: 'Scăzută' | 'Moderată' | 'Ridicată';
  primaryMetricText: string;
  summaryRo: string;
  affectedTickers: string[];
  details: Array<{ label: string; valueText: string }>;
}

export interface PortfolioMacroExposureAssessment {
  hasPositions: boolean;
  cyclicalPercent: number;
  defensivePercent: number;
  rateSensitivePercent: number;
  inflationProtectedPercent: number;
  currencySplit: Array<{ currency: CurrencyCode; percent: number }>;
  overallSummaryRo: string;
  buckets: PortfolioSensitivityBucket[];
}

export type MacroScenarioId = 'rates_plus_100bps' | 'recession' | 'high_inflation';

export interface MacroScenarioImpactLine {
  ticker: string;
  sector: string;
  weightPercent: number;
  estimatedValueDeltaPercent: number;
  estimatedDividendDeltaPercent: number;
  reasonRo: string;
}

export interface MacroScenarioOutcome {
  id: MacroScenarioId;
  title: string;
  subtitle: string;
  estimatedPortfolioDeltaPercent: number;
  estimatedPortfolioDeltaDisplay: number;
  estimatedDividendDeltaPercent: number;
  estimatedDividendDeltaDisplay: number;
  realPurchasingPowerNote?: string;
  explanationRo: string;
  disclaimerRo: string;
  positionImpacts: MacroScenarioImpactLine[];
}

/* ============================================================================
 * Extensii Analiză Companie (stil Seeking Alpha) & Tracker Dividende Pro
 * ============================================================================ */

export type LetterGrade =
  | 'A+'
  | 'A'
  | 'A-'
  | 'B+'
  | 'B'
  | 'B-'
  | 'C+'
  | 'C'
  | 'C-'
  | 'D+'
  | 'D'
  | 'F'
  | 'indisponibil';

export interface FactorMetricRow {
  id: string;
  label: string;
  weightPercent: number;
  companyValueText: string;
  sectorAverageText: string;
  score: number | null; // 0-100 sau null dacă indisponibil
  grade: LetterGrade;
  noteRo: string;
}

export interface FactorGradeDetail {
  id: 'valuation' | 'growth' | 'profitability' | 'momentum' | 'revisions';
  label: string;
  explanationId: string;
  weightPercent: number;
  score: number | null;
  grade: LetterGrade;
  summaryRo: string;
  metrics: FactorMetricRow[];
}

export interface FactorGradesAssessment {
  ticker: string;
  sector: string;
  overallScore: number | null;
  overallGrade: LetterGrade;
  methodologyNote: string;
  source: string;
  lastUpdated: string;
  factors: FactorGradeDetail[];
}

export interface DividendGradeItem {
  id: 'safety' | 'growth' | 'yield' | 'consistency';
  label: string;
  explanationId: string;
  score: number | null;
  grade: LetterGrade;
  metricSummary: string;
  sectorComparisonText: string;
  noteRo: string;
}

export interface DividendGradesAssessment {
  available: boolean;
  overallScore: number | null;
  overallGrade: LetterGrade;
  source: string;
  lastUpdated: string;
  items: DividendGradeItem[];
}

export interface ConsensusEstimatePeriod {
  periodLabel: string; // ex: 'T4 2026', 'T1 2027', 'An fiscal 2026', 'An fiscal 2027'
  epsEstimate: number | null;
  epsLow: number | null;
  epsHigh: number | null;
  epsYoYPercent: number | null;
  revenueEstimateBillions: number | null;
  revenueYoYPercent: number | null;
  analystsCount: number | null;
}

export interface EarningsSurpriseRow {
  quarterLabel: string; // ex: 'T3 2026'
  reportDate: string; // YYYY-MM-DD
  epsEstimated: number;
  epsActual: number;
  epsSurprisePercent: number;
  revenueEstimatedBillions: number;
  revenueActualBillions: number;
  revenueSurprisePercent: number;
}

export interface EarningsCallTranscriptMeta {
  quarterLabel: string;
  callDate: string;
  source: string;
  sourceUrl?: string;
  keyHighlights: string[];
  risksMentioned: string[];
  managementTone: 'Constructiv' | 'Prudent' | 'Neutru' | 'Defensiv';
  managementToneReasonRo: string;
}

export interface InstitutionalHolderItem {
  name: string;
  sharesMillions: number | null;
  ownershipPercent: number;
  changePercent: number | null;
  asOfDate: string;
}

export interface InsiderTransactionItem {
  date: string;
  insiderName: string;
  role: string;
  action: 'Cumpărare' | 'Vânzare';
  shares: number;
  pricePerShare: number;
  totalValue: number;
  currency: CurrencyCode;
}

export interface OwnershipSnapshot {
  institutionalPercent: number | null;
  insiderPercent: number | null;
  publicFloatPercent: number | null;
  shortInterestPercentFloat: number | null;
  daysToCover: number | null;
  buybackYieldPercent: number | null;
  shareCountChange1YPercent: number | null;
  shareCountChange3YPercent: number | null;
  topInstitutionalHolders: InstitutionalHolderItem[];
  insiderTransactions: InsiderTransactionItem[];
  source: string;
  lastUpdated: string;
}

export interface SecFilingSectionSummary {
  sectionTitle: string;
  summaryRo: string;
}

export interface SecFilingRecord {
  formType: '10-K' | '10-Q' | 'Raport Anual BVB' | 'Raport Semestrial BVB' | 'KIID / Prospect ETF';
  periodLabel: string;
  filedDate: string;
  edgarUrl: string | null;
  sections: SecFilingSectionSummary[];
}

export interface DividendChangeEvent {
  ticker: string;
  companyName: string;
  changeType: 'crescut' | 'taiat' | 'suspendat' | 'stabil';
  previousAnnualDps: number;
  newAnnualDps: number;
  changePercent: number;
  currency: CurrencyCode;
  effectiveDate: string;
  source: string;
  reasonRo: string;
}

export interface CorporateSplitEvent {
  ticker: string;
  companyName: string;
  eventType: 'SPLIT' | 'STOCK_DIVIDEND';
  ratioLabel: string; // ex: '4:1' sau '+8 acțiuni / 100 deținute'
  effectiveDate: string;
  status: 'anuntat' | 'istoric';
  source: string;
  noteRo: string;
}

export interface CompanySeekingAlphaSupplement {
  ticker: string;
  source: string;
  lastUpdated: string;
  sharesOutstandingMillions: number | null;
  grossMarginPercent: number | null;
  operatingMarginPercent: number | null;
  revenueGrowth3YCagrPercent: number | null;
  epsGrowthYoYPercent: number | null;
  revisions: {
    epsUp90d: number | null;
    epsDown90d: number | null;
    revUp90d: number | null;
    revDown90d: number | null;
    source: string;
    lastUpdated: string;
  };
  peerTickers: string[];
  earningsCalendarNote: {
    expectedEps: number | null;
    expectedRevenueBillions: number | null;
    whisperFocusRo: string;
  } | null;
  consensusEstimates: ConsensusEstimatePeriod[];
  earningsSurprises: EarningsSurpriseRow[];
  transcript: EarningsCallTranscriptMeta | null;
  ownership: OwnershipSnapshot;
  secFilings: SecFilingRecord[];
  dividendChange: DividendChangeEvent | null;
  splitEvents: CorporateSplitEvent[];
}

export interface DcfValuationInputs {
  waccPercent: number;
  stage1GrowthPercent: number;
  terminalGrowthPercent: number;
  projectionYears: number;
  marginOfSafetyPercent: number;
}

export interface DcfValuationResult {
  available: boolean;
  reasonIfUnavailable?: string;
  baseFcfBillions: number | null;
  sharesOutstandingMillions: number | null;
  pvExplicitFcfBillions: number | null;
  pvTerminalValueBillions: number | null;
  totalIntrinsicEquityBillions: number | null;
  intrinsicValuePerShare: number | null;
  targetBuyPriceWithMos: number | null;
  upsidePercent: number | null;
  projectedYears: Array<{ yearOffset: number; fcfBillions: number; discountedFcfBillions: number }>;
}

export interface DdmValuationInputs {
  requiredReturnPercent: number;
  stage1GrowthPercent: number;
  stage1Years: number;
  perpetualGrowthPercent: number;
  marginOfSafetyPercent: number;
}

export interface DdmValuationResult {
  available: boolean;
  reasonIfUnavailable?: string;
  currentAnnualDps: number | null;
  gordonValuePerShare: number | null;
  twoStageValuePerShare: number | null;
  targetBuyPriceWithMos: number | null;
  upsidePercent: number | null;
}

export interface CompanyAiTranscriptSummary {
  mode: 'transcript';
  providerLabel: string;
  usedFallback: boolean;
  apiNote?: string;
  quarterLabel: string;
  callDate: string;
  source: string;
  keyHighlights: string[];
  risks: string[];
  managementTone: string;
  toneJustificationRo: string;
  factsVsOpinionsNoteRo: string;
}

export interface CompanyAiBullBearReport {
  mode: 'bull_bear';
  providerLabel: string;
  usedFallback: boolean;
  apiNote?: string;
  generatedAt: string;
  source: string;
  bullArguments: string[];
  bearArguments: string[];
  missingOrInvalidatingFactors: string[];
  educationalDisclaimerRo: string;
}

export interface RealizedForecastMonthPoint {
  monthKey: string; // YYYY-MM
  label: string; // ex: 'Ian 2026'
  kind: 'realizat' | 'prognozat';
  grossAmountDisplay: number;
  taxAmountDisplay: number;
  commissionAmountDisplay: number;
  netAmountDisplay: number;
}

export interface RealizedForecastYearPoint {
  year: number;
  kind: 'realizat' | 'prognozat';
  grossAmountDisplay: number;
  netAmountDisplay: number;
}

export type UnifiedCalendarEventType = 'ex_dividend' | 'payment' | 'earnings' | 'split';

export interface UnifiedCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  type: UnifiedCalendarEventType;
  ticker: string;
  companyName: string;
  inPortfolio: boolean;
  titleRo: string;
  detailRo: string;
  estimatedNetDisplay?: number;
  source: string;
}

export interface WhatIfAddResult {
  ticker: string;
  companyName: string;
  addedShares: number;
  addedCostDisplay: number;
  before: {
    totalValue: number;
    annualGrossDividend: number;
    annualNetDividend: number;
    monthlyNetDividend: number;
    currentYieldPercent: number;
    yieldOnCostPercent: number;
    goalProgressPercent: number | null;
    breachesCount: number;
  };
  after: {
    totalValue: number;
    annualGrossDividend: number;
    annualNetDividend: number;
    monthlyNetDividend: number;
    currentYieldPercent: number;
    yieldOnCostPercent: number;
    goalProgressPercent: number | null;
    breachesCount: number;
    bySector: AllocationSlice[];
    byCountry: AllocationSlice[];
    byCurrency: AllocationSlice[];
    byAssetType: AllocationSlice[];
    newOrWorsenedWarnings: string[];
  };
}

export interface Next12MonthDividendItem {
  ticker: string;
  companyName: string;
  country: string;
  grossAmountDisplay: number;
  taxAmountDisplay: number;
  commissionAmountDisplay: number;
  netAmountDisplay: number;
}

export interface Next12MonthDividendPoint {
  monthOffset: number; // 1..12
  year: number;
  monthIndex: number; // 1..12
  monthKey: string; // YYYY-MM
  shortLabel: string; // ex: 'Ian 27'
  fullLabel: string; // ex: 'Ianuarie 2027'
  grossAmountDisplay: number;
  taxAmountDisplay: number;
  commissionAmountDisplay: number;
  netAmountDisplay: number;
  cumulativeGrossDisplay: number;
  cumulativeNetDisplay: number;
  items: Next12MonthDividendItem[];
}

export interface Next12MonthsDividendProjection {
  startMonthKey: string;
  months: Next12MonthDividendPoint[];
  totalGross12M: number;
  totalTax12M: number;
  totalCommission12M: number;
  totalNet12M: number;
  averageMonthlyGross: number;
  averageMonthlyNet: number;
  peakMonth: {
    label: string;
    netAmountDisplay: number;
    grossAmountDisplay: number;
  } | null;
}

export type MarketDropShockMode = 'uniform' | 'beta_adjusted';

export interface MarketDropPositionImpact {
  ticker: string;
  companyName: string;
  sector: string;
  betaUsed: number;
  betaAvailable: boolean;
  appliedDropPercent: number;
  valueBefore: number;
  valueAfter: number;
  lossValue: number;
  weightBeforePercent: number;
  weightAfterPercent: number;
}

export interface MarketDropPortfolioSnapshot {
  investedValue: number;
  cashValue: number;
  totalWealthValue: number;
  equityAllocationPercent: number;
  cashAllocationPercent: number;
}

export interface MarketDropSimulationResult {
  dropPercent: number;
  shockMode: MarketDropShockMode;
  before: MarketDropPortfolioSnapshot;
  after: MarketDropPortfolioSnapshot;
  investedDropPercent: number;
  totalWealthDropPercent: number;
  investedLossValue: number;
  cashAllocationDeltaPp: number;
  positions: MarketDropPositionImpact[];
}

export type DividendYieldHeatmapTier = 'none' | 'low' | 'moderate' | 'high' | 'very_high';

export interface DividendYieldHeatmapItem {
  ticker: string;
  companyName: string;
  sector: string;
  country: string;
  currentYieldPercent: number | null;
  yieldOnCostPercent: number | null;
  weightPercent: number;
  marketValueDisplay: number;
  annualGrossDisplay: number;
  annualNetDisplay: number;
  incomeSharePercent: number;
  tier: DividendYieldHeatmapTier;
}

export interface DividendYieldHeatmapSummary {
  items: DividendYieldHeatmapItem[];
  weightedAvgYieldPercent: number;
  topYieldAsset: DividendYieldHeatmapItem | null;
  topIncomeAsset: DividendYieldHeatmapItem | null;
  payingCount: number;
  nonPayingCount: number;
  totalAnnualNetDisplay: number;
}

export interface DividendPatternDateMarker {
  id: string;
  date: string; // YYYY-MM-DD
  year: number;
  monthIndex: number; // 1..12
  dayOfMonth: number; // 1..31
  type: 'ex_dividend' | 'payment';
  ticker: string;
  companyName: string;
  country: string;
  estimatedGrossDisplay: number;
  estimatedNetDisplay: number;
  basisRo: string;
  historicalRefDate: string | null;
  confidence: 'anuntat' | 'istoric';
}

export interface PortfolioDripHoldingResult {
  ticker: string;
  companyName: string;
  paysDividend: boolean;
  currentPriceDisplay: number;
  initialShares: number;
  finalSharesWithDrip: number;
  addedSharesFromDrip: number;
  payoutsPerYear: number;
  effectiveYieldPercent: number;
  initialValueDisplay: number;
  finalValueWithoutDrip: number;
  finalValueWithDrip: number;
  dripCompoundBonusDisplay: number;
  dripCompoundBonusPercent: number;
  initialAnnualDividendDisplay: number;
  finalAnnualDividendWithDripDisplay: number;
}

export interface PortfolioDripSimulationResult {
  years: number;
  includeTaxesAndFees: boolean;
  annualPriceGrowthPercent: number;
  annualDividendGrowthPercent: number;
  initialPortfolioValue: number;
  finalWithoutDripValue: number;
  finalWithDripValue: number;
  dripCompoundBonusValue: number;
  dripCompoundBonusPercent: number;
  initialAnnualDividend: number;
  finalAnnualDividendWithDrip: number;
  payingHoldingsCount: number;
  nonPayingHoldingsCount: number;
  yearlyRows: DripYearRow[];
  holdings: PortfolioDripHoldingResult[];
}

export interface IndustryExposureItem {
  industry: string;
  sector: string;
  valueDisplay: number;
  weightPercent: number;
  tickers: string[];
}

export interface SectorExposureNode {
  sector: string;
  valueDisplay: number;
  weightPercent: number;
  exceedsLimit: boolean;
  isTopConcentration: boolean;
  industries: IndustryExposureItem[];
  tickers: string[];
}

export interface SectorIndustryExposureSummary {
  totalValueDisplay: number;
  sectorCount: number;
  industryCount: number;
  hhiScore: number;
  effectiveSectors: number;
  diversificationRating:
    | 'Bine diversificat'
    | 'Diversificare moderată'
    | 'Concentrare ridicată'
    | 'Fără date';
  maxSectorLimitPercent: number;
  overweightSectorsCount: number;
  topSector: SectorExposureNode | null;
  topIndustry: IndustryExposureItem | null;
  sectors: SectorExposureNode[];
  industries: IndustryExposureItem[];
}

export interface TreemapRect<T = unknown> {
  item: T;
  x: number;
  y: number;
  w: number;
  h: number;
}






