/**
 * Registru central pentru DataProvider-ele InvestMind.
 */
import type { DataProviderConfig, DataProviderId, DataProviderMetadata, IDataProvider } from './IDataProvider';
import { MockDataProvider } from './MockDataProvider';
import {
  AlphaVantageProvider,
  FinnhubProvider,
  FmpDataProvider,
  YFinanceFastApiProvider,
} from './ExternalProviders';

export const DATA_PROVIDER_OPTIONS: DataProviderMetadata[] = [
  new MockDataProvider().metadata,
  new YFinanceFastApiProvider().metadata,
  new FmpDataProvider().metadata,
  new AlphaVantageProvider().metadata,
  new FinnhubProvider().metadata,
];

const mockSingleton = new MockDataProvider();

export function createDataProvider(config: DataProviderConfig): IDataProvider {
  switch (config.providerId) {
    case 'yfinance_fastapi':
      return new YFinanceFastApiProvider(config.backendUrl || '/api/py');
    case 'fmp':
      return new FmpDataProvider();
    case 'alphavantage':
      return new AlphaVantageProvider();
    case 'finnhub':
      return new FinnhubProvider();
    case 'mock':
    default:
      return mockSingleton;
  }
}

export type { DataProviderConfig, DataProviderId, DataProviderMetadata, IDataProvider };
export { DataProviderError } from './IDataProvider';
