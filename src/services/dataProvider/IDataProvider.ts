/**
 * Interfață unificată DataProvider pentru InvestMind.
 * Orice sursă de date (Mock, FastAPI+yfinance, FMP, Alpha Vantage, Finnhub)
 * implementează acest contract, garantând interschimbabilitatea fără modificarea UI-ului.
 */
import type { CompanyProfile } from '../../types/finance';

export type DataProviderId = 'mock' | 'yfinance_fastapi' | 'fmp' | 'alphavantage' | 'finnhub';

export interface DataProviderMetadata {
  id: DataProviderId;
  label: string;
  description: string;
  requiresApiKey: boolean;
  requiresBackendUrl: boolean;
  defaultBaseUrl?: string;
}

export interface DataResponse<T> {
  data: T;
  source: string;
  lastUpdated: string;
  fromCache: boolean;
}

export class DataProviderError extends Error {
  public readonly code: 'RATE_LIMIT' | 'NETWORK' | 'NOT_FOUND' | 'CONFIG' | 'UPSTREAM';

  constructor(
    message: string,
    code: 'RATE_LIMIT' | 'NETWORK' | 'NOT_FOUND' | 'CONFIG' | 'UPSTREAM',
  ) {
    super(message);
    this.name = 'DataProviderError';
    this.code = code;
  }
}

export interface DataProviderConfig {
  providerId: DataProviderId;
  backendUrl?: string;
}

export interface IDataProvider {
  readonly metadata: DataProviderMetadata;
  getCompanyProfile(ticker: string): Promise<DataResponse<CompanyProfile>>;
  listCompanies(): Promise<DataResponse<CompanyProfile[]>>;
  searchCompanies(query: string): Promise<DataResponse<CompanyProfile[]>>;
}
