/**
 * Interfață unificată pentru adaptoarele AI și agentul cu unelte din InvestMind.
 */
import type {
  CompanyProfile,
  ConcentrationThresholds,
  EvaluatedPriceAlert,
  InvestmentThesis,
  MacroSnapshot,
  PortfolioSummary,
  PreBuyChecklistResult,
  Transaction,
} from '../../types/finance';
import type { IDataProvider } from '../dataProvider';

export type AiProviderId =
  | 'gemini_server'
  | 'gemini_direct'
  | 'anthropic'
  | 'openai'
  | 'grok'
  | 'local_openai';

export interface AiProviderDescriptor {
  id: AiProviderId;
  label: string;
  subtitle: string;
  requiresApiKey: boolean;
  requiresBaseUrl: boolean;
  defaultModel: string;
  defaultBaseUrl?: string;
}

export interface AiSettings {
  activeProvider: AiProviderId;
  models: Record<AiProviderId, string>;
  localBaseUrl: string;
  localCompactMode?: boolean;
  localMaxContextChars?: number;
}

export type AgentToolName =
  | 'read_portfolio'
  | 'get_company_data'
  | 'compare_companies'
  | 'calculate_metrics'
  | 'read_news'
  | 'search_lessons'
  | 'check_investment_thesis'
  | 'build_prebuy_checklist'
  | 'read_macro_context';

export interface AgentToolTraceItem {
  id: string;
  tool: AgentToolName;
  labelRo: string;
  args: Record<string, unknown>;
  summary: string;
  source: string;
  dataTimestamp: string;
  chunked?: boolean;
  chunkInfo?: string;
  status: 'ok' | 'missing_data' | 'error';
}

export interface AgentDataSourceCitation {
  source: string;
  asOf: string;
  scope: string;
}

export type AgentWorkflowMode =
  | 'chat'
  | 'thesis'
  | 'devils_advocate'
  | 'checklist'
  | 'weekly_summary'
  | 'read_company'
  | 'explain_metric';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  providerLabel?: string;
  dataUsedSummary?: string[];
  unknownsSummary?: string[];
  toolTraces?: AgentToolTraceItem[];
  sourcesCited?: AgentDataSourceCitation[];
  reasoningSteps?: string[];
  compactContextUsed?: {
    enabled: boolean;
    chunksProcessed: number;
    charBudget: number;
    summarizedHistoryCount: number;
  };
  checklistResult?: PreBuyChecklistResult;
  mode?: AgentWorkflowMode;
}

export interface AiContextSnapshot {
  portfolio: PortfolioSummary;
  activeCompany: CompanyProfile | null;
  companiesByTicker?: Record<string, CompanyProfile>;
  transactions?: Transaction[];
  theses?: InvestmentThesis[];
  thresholds?: ConcentrationThresholds;
  priceAlerts?: EvaluatedPriceAlert[];
  provider?: IDataProvider;
  macroSnapshot?: MacroSnapshot;
}

export interface GeminiFunctionCallItem {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface GeminiToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface IAiProviderAdapter {
  readonly descriptor: AiProviderDescriptor;
  sendMessage(params: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    systemInstruction: string;
    model: string;
    apiKey?: string;
    baseUrl?: string;
  }): Promise<string>;
}
