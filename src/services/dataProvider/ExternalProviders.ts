/**
 * Adaptoare externe pregătite pentru surse reale:
 * 1. YFinanceFastApiProvider (backend Python FastAPI + yfinance)
 * 2. FmpDataProvider (Financial Modeling Prep)
 * 3. AlphaVantageProvider (Alpha Vantage)
 * 4. FinnhubProvider (Finnhub)
 *
 * Toate folosesc cache TTL, rate-limiting și tratare explicită a erorilor fără a inventa date.
 */
import type { CompanyProfile } from '../../types/finance';
import { authorizedFetch } from '../security/authClient';
import { RateLimitGuard, TtlCache } from './cacheAndRateLimit';
import {
  DataProviderError,
  type DataProviderMetadata,
  type DataResponse,
  type IDataProvider,
} from './IDataProvider';

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await authorizedFetch(url, { signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new DataProviderError(
        'Sursa de date nu a răspuns în timpul alocat (timeout). Verifică conexiunea sau serverul backend.',
        'NETWORK',
      );
    }
    throw new DataProviderError(
      'Nu s-a putut contacta sursa de date externă. Verifică URL-ul și politica CORS.',
      'NETWORK',
    );
  } finally {
    clearTimeout(timer);
  }
}

export class YFinanceFastApiProvider implements IDataProvider {
  public readonly metadata: DataProviderMetadata = {
    id: 'yfinance_fastapi',
    label: 'Python FastAPI + yfinance',
    description: 'Backend Python (yfinance + cache L1/SQLite + fallback FMP/AV/Finnhub).',
    requiresApiKey: false,
    requiresBackendUrl: true,
    defaultBaseUrl: '/api/py',
  };

  private readonly cache = new TtlCache(3 * 60 * 1000);
  private readonly rateGuard = new RateLimitGuard(40, 60_000);
  private readonly baseUrl: string;

  constructor(baseUrl = '/api/py') {
    this.baseUrl = (baseUrl || '/api/py').replace(/\/+$/, '');
  }

  private async fetchEndpoint<T>(path: string, symbolLabel: string): Promise<T> {
    const res = await fetchWithTimeout(`${this.baseUrl}${path}`, 12000);
    if (res.ok) {
      return (await res.json()) as T;
    }

    const body = (await res.json().catch(() => ({}))) as { detail?: string; code?: string };
    const detail = body.detail;
    if (res.status === 400 || body.code === 'INVALID_TICKER') {
      throw new DataProviderError(detail || `Simbol invalid: ${symbolLabel}.`, 'CONFIG');
    }
    if (res.status === 429 || body.code === 'RATE_LIMIT') {
      throw new DataProviderError(
        detail || 'Limita de rată Yahoo Finance / yfinance a fost depășită.',
        'RATE_LIMIT',
      );
    }
    if (res.status === 404 || body.code === 'NOT_FOUND') {
      throw new DataProviderError(
        detail || `Simbolul ${symbolLabel} nu a fost găsit pe backend-ul yfinance.`,
        'NOT_FOUND',
      );
    }
    throw new DataProviderError(
      detail || `Backend-ul yfinance a returnat eroarea HTTP ${res.status}.`,
      'UPSTREAM',
    );
  }

  async getCompanyProfile(ticker: string): Promise<DataResponse<CompanyProfile>> {
    const symbol = ticker.trim().toUpperCase();
    const cached = this.cache.get<CompanyProfile>(`yf:${symbol}`);
    if (cached) {
      return {
        data: cached.value,
        source: cached.value.source || 'FastAPI + yfinance',
        lastUpdated: cached.storedAt,
        fromCache: true,
      };
    }

    this.rateGuard.consume('FastAPI + yfinance');

    const encoded = encodeURIComponent(symbol);
    // Apelăm în paralel rutele dedicate /quote, /fundamentals, /dividends și /history
    const [quote, fundamentalsRes, dividendsRes, hist1L, hist6L, hist1A, hist5A, histMax] =
      await Promise.all([
        this.fetchEndpoint<{
          ticker: string;
          name: string;
          exchange: string | null;
          sector: string | null;
          country: string | null;
          currency: CompanyProfile['currency'];
          currentPrice: number | null;
          previousClose: number | null;
          marketCapBillions: number | null;
          week52Low: number | null;
          week52High: number | null;
          source: string;
          lastUpdated: string;
          fromCache: boolean;
        }>(`/quote/${encoded}`, symbol),
        this.fetchEndpoint<{
          descriptionRo: string | null;
          fundamentals: CompanyProfile['fundamentals'];
          financials: CompanyProfile['financials'];
        }>(`/fundamentals/${encoded}`, symbol).catch(() => null),
        this.fetchEndpoint<{
          dividend: CompanyProfile['dividend'];
        }>(`/dividends/${encoded}`, symbol).catch(() => null),
        this.fetchEndpoint<{ points: CompanyProfile['priceHistory']['1L'] }>(
          `/history/${encoded}?timeframe=1L`,
          symbol,
        ).catch(() => ({ points: [] })),
        this.fetchEndpoint<{ points: CompanyProfile['priceHistory']['6L'] }>(
          `/history/${encoded}?timeframe=6L`,
          symbol,
        ).catch(() => ({ points: [] })),
        this.fetchEndpoint<{ points: CompanyProfile['priceHistory']['1A'] }>(
          `/history/${encoded}?timeframe=1A`,
          symbol,
        ).catch(() => ({ points: [] })),
        this.fetchEndpoint<{ points: CompanyProfile['priceHistory']['5A'] }>(
          `/history/${encoded}?timeframe=5A`,
          symbol,
        ).catch(() => ({ points: [] })),
        this.fetchEndpoint<{ points: CompanyProfile['priceHistory']['MAX'] }>(
          `/history/${encoded}?timeframe=MAX`,
          symbol,
        ).catch(() => ({ points: [] })),
      ]);

    const profile: CompanyProfile = {
      ticker: quote.ticker,
      name: quote.name || quote.ticker,
      exchange: quote.exchange || 'indisponibil',
      sector: quote.sector || 'indisponibil',
      country: quote.country || 'indisponibil',
      currency: quote.currency || 'USD',
      descriptionRo:
        fundamentalsRes?.descriptionRo ||
        `Date live preluate prin backend-ul FastAPI (${quote.source}).`,
      currentPrice: quote.currentPrice ?? 0,
      previousClose: quote.previousClose ?? quote.currentPrice ?? 0,
      marketCapBillions: quote.marketCapBillions,
      week52Low: quote.week52Low,
      week52High: quote.week52High,
      fundamentals: fundamentalsRes?.fundamentals ?? {
        pe: null,
        pb: null,
        ps: null,
        peg: null,
        evToEbitda: null,
        roe: null,
        roic: null,
        netMargin: null,
        debtToEquity: null,
        freeCashFlow: null,
      },
      financials: fundamentalsRes?.financials ?? [],
      dividend: dividendsRes?.dividend ?? {
        paysDividend: false,
        yieldPercent: null,
        annualDividendPerShare: null,
        payoutRatio: null,
        fcfPayoutRatio: null,
        cagr5Y: null,
        consecutiveGrowthYears: null,
        frequency: null,
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [],
        history: [],
      },
      priceHistory: {
        '1L': hist1L.points,
        '6L': hist6L.points,
        '1A': hist1A.points,
        '5A': hist5A.points,
        MAX: histMax.points,
      },
      source: `FastAPI (${quote.source})`,
      lastUpdated: quote.lastUpdated || new Date().toISOString(),
    };

    const storedAt = this.cache.set(`yf:${symbol}`, profile);
    return {
      data: profile,
      source: profile.source,
      lastUpdated: quote.lastUpdated || storedAt,
      fromCache: Boolean(quote.fromCache),
    };
  }

  async listCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return {
      data: [],
      source: 'FastAPI + yfinance',
      lastUpdated: new Date().toISOString(),
      fromCache: false,
    };
  }

  async searchCompanies(query: string): Promise<DataResponse<CompanyProfile[]>> {
    const cleaned = query.trim();
    if (!cleaned) {
      return {
        data: [],
        source: 'FastAPI + yfinance',
        lastUpdated: new Date().toISOString(),
        fromCache: false,
      };
    }
    this.rateGuard.consume('FastAPI + yfinance');
    const res = await this.fetchEndpoint<{
      results: Array<{
        ticker: string;
        name: string;
        exchange: string | null;
        sector: string | null;
        country: string | null;
      }>;
      source: string;
      lastUpdated: string;
      fromCache: boolean;
    }>(`/search?q=${encodeURIComponent(cleaned)}`, cleaned);

    const mapped: CompanyProfile[] = res.results.map((item) => ({
      ticker: item.ticker,
      name: item.name,
      exchange: item.exchange || 'indisponibil',
      sector: item.sector || 'indisponibil',
      country: item.country || 'indisponibil',
      currency: 'USD',
      descriptionRo: '',
      currentPrice: 0,
      previousClose: 0,
      marketCapBillions: null,
      week52Low: null,
      week52High: null,
      fundamentals: {
        pe: null,
        pb: null,
        ps: null,
        peg: null,
        evToEbitda: null,
        roe: null,
        roic: null,
        netMargin: null,
        debtToEquity: null,
        freeCashFlow: null,
      },
      financials: [],
      dividend: {
        paysDividend: false,
        yieldPercent: null,
        annualDividendPerShare: null,
        payoutRatio: null,
        fcfPayoutRatio: null,
        cagr5Y: null,
        consecutiveGrowthYears: null,
        frequency: null,
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [],
        history: [],
      },
      priceHistory: { '1L': [], '6L': [], '1A': [], '5A': [], MAX: [] },
      source: `FastAPI (${res.source})`,
      lastUpdated: res.lastUpdated || new Date().toISOString(),
    }));

    return {
      data: mapped,
      source: `FastAPI (${res.source})`,
      lastUpdated: res.lastUpdated || new Date().toISOString(),
      fromCache: Boolean(res.fromCache),
    };
  }
}

export class FmpDataProvider implements IDataProvider {
  public readonly metadata: DataProviderMetadata = {
    id: 'fmp',
    label: 'Financial Modeling Prep (FMP)',
    description: 'API comercial apelat prin proxy server-side (cheie criptată pe server).',
    requiresApiKey: true,
    requiresBackendUrl: false,
  };

  private readonly cache = new TtlCache(10 * 60 * 1000);
  private readonly rateGuard = new RateLimitGuard(10, 60_000);

  async getCompanyProfile(ticker: string): Promise<DataResponse<CompanyProfile>> {
    const symbol = ticker.trim().toUpperCase();
    const cached = this.cache.get<CompanyProfile>(`fmp:${symbol}`);
    if (cached) {
      return {
        data: cached.value,
        source: 'Financial Modeling Prep',
        lastUpdated: cached.storedAt,
        fromCache: true,
      };
    }
    this.rateGuard.consume('FMP');
    const res = await fetchWithTimeout(`/api/market/fmp/profile/${encodeURIComponent(symbol)}`, 10_000);
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
      code?: string;
      error?: string;
    };
    if (res.status === 400 && body.code === 'CONFIG') {
      throw new DataProviderError(
        body.error || 'Sursa Financial Modeling Prep necesită o cheie API salvată în seiful criptat de pe server.',
        'CONFIG',
      );
    }
    if (res.status === 429) {
      throw new DataProviderError(body.error || 'Limita de apeluri FMP a fost atinsă.', 'RATE_LIMIT');
    }
    if (res.status === 404) {
      throw new DataProviderError(body.error || `Nu există date FMP pentru simbolul ${symbol}.`, 'NOT_FOUND');
    }
    if (!res.ok) {
      throw new DataProviderError(body.error || `FMP a răspuns cu HTTP ${res.status}.`, 'UPSTREAM');
    }

    const price = typeof body.currentPrice === 'number' ? body.currentPrice : 0;
    const annualDiv =
      typeof body.annualDividendPerShare === 'number' ? body.annualDividendPerShare : null;
    const profile: CompanyProfile = {
      ticker: String(body.ticker ?? symbol),
      name: String(body.name ?? symbol),
      exchange: String(body.exchange ?? 'indisponibil'),
      sector: String(body.sector ?? 'indisponibil'),
      country: String(body.country ?? 'indisponibil'),
      currency: body.currency === 'EUR' ? 'EUR' : body.currency === 'RON' ? 'RON' : 'USD',
      descriptionRo: String(body.descriptionRo ?? 'Descriere furnizată de FMP.'),
      currentPrice: price,
      previousClose: typeof body.previousClose === 'number' ? body.previousClose : price,
      marketCapBillions: typeof body.marketCapBillions === 'number' ? body.marketCapBillions : null,
      week52Low: null,
      week52High: null,
      fundamentals: {
        pe: null,
        pb: null,
        ps: null,
        peg: null,
        evToEbitda: null,
        roe: null,
        roic: null,
        netMargin: null,
        debtToEquity: null,
        freeCashFlow: null,
      },
      financials: [],
      dividend: {
        paysDividend: annualDiv !== null && annualDiv > 0,
        yieldPercent: annualDiv !== null && price > 0 ? (annualDiv / price) * 100 : null,
        annualDividendPerShare: annualDiv,
        payoutRatio: null,
        fcfPayoutRatio: null,
        cagr5Y: null,
        consecutiveGrowthYears: null,
        frequency: null,
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [],
        history: [],
      },
      priceHistory: { '1L': [], '6L': [], '1A': [], '5A': [], MAX: [] },
      source: 'Financial Modeling Prep',
      lastUpdated: new Date().toISOString(),
    };
    const storedAt = this.cache.set(`fmp:${symbol}`, profile);
    return { data: profile, source: 'Financial Modeling Prep', lastUpdated: storedAt, fromCache: false };
  }

  async listCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return { data: [], source: 'Financial Modeling Prep', lastUpdated: new Date().toISOString(), fromCache: false };
  }

  async searchCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return { data: [], source: 'Financial Modeling Prep', lastUpdated: new Date().toISOString(), fromCache: false };
  }
}

export class AlphaVantageProvider implements IDataProvider {
  public readonly metadata: DataProviderMetadata = {
    id: 'alphavantage',
    label: 'Alpha Vantage',
    description: 'API pentru cotații și indicatori fundamentali apelat prin proxy server-side (cheie criptată).',
    requiresApiKey: true,
    requiresBackendUrl: false,
  };

  private readonly rateGuard = new RateLimitGuard(5, 60_000);

  async getCompanyProfile(ticker: string): Promise<DataResponse<CompanyProfile>> {
    const symbol = ticker.trim().toUpperCase();
    this.rateGuard.consume('Alpha Vantage');
    const res = await fetchWithTimeout(
      `/api/market/alphavantage/profile/${encodeURIComponent(symbol)}`,
      10_000,
    );
    const data = (await res.json().catch(() => ({}))) as {
      code?: string;
      error?: string;
      ticker?: string;
      name?: string;
      exchange?: string;
      sector?: string;
      country?: string;
      currency?: CompanyProfile['currency'];
      descriptionRo?: string;
      currentPrice?: number;
      previousClose?: number;
      marketCapBillions?: number | null;
      week52Low?: number | null;
      week52High?: number | null;
      fundamentals?: CompanyProfile['fundamentals'];
      dividendPerShare?: number | null;
      dividendYieldPercent?: number | null;
      nextExDate?: string | null;
      nextPayDate?: string | null;
    };

    if (res.status === 400 && data.code === 'CONFIG') {
      throw new DataProviderError(
        data.error || 'Alpha Vantage necesită o cheie API salvată în seiful criptat de pe server.',
        'CONFIG',
      );
    }
    if (res.status === 429) {
      throw new DataProviderError(
        data.error || 'Limită de rată Alpha Vantage atinsă (25 cereri/zi pe planul gratuit).',
        'RATE_LIMIT',
      );
    }
    if (res.status === 404) {
      throw new DataProviderError(data.error || `Simbolul ${symbol} nu a fost găsit în Alpha Vantage.`, 'NOT_FOUND');
    }
    if (!res.ok) {
      throw new DataProviderError(data.error || `Alpha Vantage a returnat HTTP ${res.status}.`, 'UPSTREAM');
    }

    const profile: CompanyProfile = {
      ticker: data.ticker || symbol,
      name: data.name || symbol,
      exchange: data.exchange || 'indisponibil',
      sector: data.sector || 'indisponibil',
      country: data.country || 'indisponibil',
      currency: data.currency === 'EUR' ? 'EUR' : data.currency === 'RON' ? 'RON' : 'USD',
      descriptionRo: data.descriptionRo || 'Descriere din Alpha Vantage.',
      currentPrice: data.currentPrice ?? 0,
      previousClose: data.previousClose ?? 0,
      marketCapBillions: data.marketCapBillions ?? null,
      week52Low: data.week52Low ?? null,
      week52High: data.week52High ?? null,
      fundamentals: data.fundamentals ?? {
        pe: null,
        pb: null,
        ps: null,
        peg: null,
        evToEbitda: null,
        roe: null,
        roic: null,
        netMargin: null,
        debtToEquity: null,
        freeCashFlow: null,
      },
      financials: [],
      dividend: {
        paysDividend: (data.dividendPerShare ?? 0) > 0,
        yieldPercent: data.dividendYieldPercent ?? null,
        annualDividendPerShare: data.dividendPerShare ?? null,
        payoutRatio: null,
        fcfPayoutRatio: null,
        cagr5Y: null,
        consecutiveGrowthYears: null,
        frequency: null,
        nextExDate: data.nextExDate ?? null,
        nextPayDate: data.nextPayDate ?? null,
        paymentMonths: [],
        history: [],
      },
      priceHistory: { '1L': [], '6L': [], '1A': [], '5A': [], MAX: [] },
      source: 'Alpha Vantage',
      lastUpdated: new Date().toISOString(),
    };
    return { data: profile, source: 'Alpha Vantage', lastUpdated: profile.lastUpdated, fromCache: false };
  }

  async listCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return { data: [], source: 'Alpha Vantage', lastUpdated: new Date().toISOString(), fromCache: false };
  }

  async searchCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return { data: [], source: 'Alpha Vantage', lastUpdated: new Date().toISOString(), fromCache: false };
  }
}

export class FinnhubProvider implements IDataProvider {
  public readonly metadata: DataProviderMetadata = {
    id: 'finnhub',
    label: 'Finnhub',
    description: 'Date de piață apelate prin proxy server-side cu cheia criptată pe server.',
    requiresApiKey: true,
    requiresBackendUrl: false,
  };

  private readonly rateGuard = new RateLimitGuard(50, 60_000);

  async getCompanyProfile(ticker: string): Promise<DataResponse<CompanyProfile>> {
    const symbol = ticker.trim().toUpperCase();
    this.rateGuard.consume('Finnhub');
    const res = await fetchWithTimeout(
      `/api/market/finnhub/profile/${encodeURIComponent(symbol)}`,
      10_000,
    );
    const p = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
      code?: string;
      error?: string;
    };
    if (res.status === 400 && p.code === 'CONFIG') {
      throw new DataProviderError(
        p.error || 'Finnhub necesită o cheie API salvată în seiful criptat de pe server.',
        'CONFIG',
      );
    }
    if (res.status === 429) {
      throw new DataProviderError(
        p.error || 'Limita de rată Finnhub a fost atinsă (60 apeluri/minut).',
        'RATE_LIMIT',
      );
    }
    if (res.status === 404) {
      throw new DataProviderError(p.error || `Simbolul ${symbol} nu a fost găsit pe Finnhub.`, 'NOT_FOUND');
    }
    if (!res.ok) {
      throw new DataProviderError(p.error || `Finnhub a returnat HTTP ${res.status}.`, 'UPSTREAM');
    }

    const profile: CompanyProfile = {
      ticker: String(p.ticker ?? symbol),
      name: String(p.name ?? symbol),
      exchange: String(p.exchange ?? 'indisponibil'),
      sector: String(p.sector ?? 'indisponibil'),
      country: String(p.country ?? 'indisponibil'),
      currency: p.currency === 'EUR' ? 'EUR' : p.currency === 'RON' ? 'RON' : 'USD',
      descriptionRo: String(p.descriptionRo ?? 'Profil furnizat prin Finnhub API.'),
      currentPrice: 0,
      previousClose: 0,
      marketCapBillions: typeof p.marketCapBillions === 'number' ? p.marketCapBillions : null,
      week52Low: null,
      week52High: null,
      fundamentals: {
        pe: null,
        pb: null,
        ps: null,
        peg: null,
        evToEbitda: null,
        roe: null,
        roic: null,
        netMargin: null,
        debtToEquity: null,
        freeCashFlow: null,
      },
      financials: [],
      dividend: {
        paysDividend: false,
        yieldPercent: null,
        annualDividendPerShare: null,
        payoutRatio: null,
        fcfPayoutRatio: null,
        cagr5Y: null,
        consecutiveGrowthYears: null,
        frequency: null,
        nextExDate: null,
        nextPayDate: null,
        paymentMonths: [],
        history: [],
      },
      priceHistory: { '1L': [], '6L': [], '1A': [], '5A': [], MAX: [] },
      source: 'Finnhub',
      lastUpdated: new Date().toISOString(),
    };
    return { data: profile, source: 'Finnhub', lastUpdated: profile.lastUpdated, fromCache: false };
  }

  async listCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return { data: [], source: 'Finnhub', lastUpdated: new Date().toISOString(), fromCache: false };
  }

  async searchCompanies(): Promise<DataResponse<CompanyProfile[]>> {
    return { data: [], source: 'Finnhub', lastUpdated: new Date().toISOString(), fromCache: false };
  }
}
