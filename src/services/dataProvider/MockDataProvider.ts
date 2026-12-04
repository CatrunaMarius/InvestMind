/**
 * Implementare DataProvider realistă pentru prototipul MVP.
 * Datele sunt structurate exact în formatul răspunsului final așteptat de la FastAPI + yfinance.
 */
import { COMPANY_LIST, MOCK_COMPANIES } from '../../data/mockCompanies';
import type { CompanyProfile } from '../../types/finance';
import { RateLimitGuard, TtlCache } from './cacheAndRateLimit';
import {
  DataProviderError,
  type DataProviderMetadata,
  type DataResponse,
  type IDataProvider,
} from './IDataProvider';

export class MockDataProvider implements IDataProvider {
  public readonly metadata: DataProviderMetadata = {
    id: 'mock',
    label: 'Date Simulate (yfinance)',
    description: 'Set realist pre-încărcat pentru testare rapidă și demonstrație offline.',
    requiresApiKey: false,
    requiresBackendUrl: false,
  };

  private readonly cache = new TtlCache(5 * 60 * 1000);
  private readonly rateGuard = new RateLimitGuard(120, 60_000);

  async getCompanyProfile(ticker: string): Promise<DataResponse<CompanyProfile>> {
    const normalized = ticker.trim().toUpperCase();
    const cached = this.cache.get<CompanyProfile>(`company:${normalized}`);
    if (cached) {
      return {
        data: cached.value,
        source: cached.value.source,
        lastUpdated: cached.value.lastUpdated,
        fromCache: true,
      };
    }

    this.rateGuard.consume(this.metadata.label);
    const found = MOCK_COMPANIES[normalized];
    if (!found) {
      throw new DataProviderError(
        `Simbolul „${normalized}” nu există în baza de date demonstrativă. Conectează un backend FastAPI + yfinance sau alege una dintre companiile disponibile.`,
        'NOT_FOUND',
      );
    }

    this.cache.set(`company:${normalized}`, found);
    return {
      data: found,
      source: found.source,
      lastUpdated: found.lastUpdated,
      fromCache: false,
    };
  }

  async listCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    const cached = this.cache.get<CompanyProfile[]>('companies:all');
    if (cached) {
      return {
        data: cached.value,
        source: this.metadata.label,
        lastUpdated: cached.storedAt,
        fromCache: true,
      };
    }

    this.rateGuard.consume(this.metadata.label);
    const storedAt = this.cache.set('companies:all', COMPANY_LIST);
    return {
      data: COMPANY_LIST,
      source: this.metadata.label,
      lastUpdated: storedAt,
      fromCache: false,
    };
  }

  async searchCompanies(query: string): Promise<DataResponse<CompanyProfile[]>> {
    const q = query.trim().toLowerCase();
    const all = await this.listCompanies();
    if (!q) return all;
    const filtered = all.data.filter(
      (c) =>
        c.ticker.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.sector.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q),
    );
    return {
      data: filtered,
      source: all.source,
      lastUpdated: all.lastUpdated,
      fromCache: all.fromCache,
    };
  }
}
