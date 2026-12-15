import { FinanceError, isFinanceErrorCode } from '../domain/errors';
import type { PricePoint, Quote, Series, SymbolSuggestion, TimeWindow } from '../domain/types';
import type { MarketDataProvider } from './MarketDataProvider';

const REQUEST_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isQuote(value: unknown): value is Quote {
  return (
    isRecord(value) &&
    typeof value.symbol === 'string' &&
    typeof value.price === 'number' &&
    typeof value.change === 'number' &&
    typeof value.changePercent === 'number' &&
    typeof value.currency === 'string'
  );
}

function isPoint(value: unknown): value is PricePoint {
  return isRecord(value) && typeof value.timestamp === 'number' && typeof value.close === 'number';
}

function isSeries(value: unknown): value is Series {
  return (
    isRecord(value) &&
    typeof value.symbol === 'string' &&
    typeof value.window === 'string' &&
    Array.isArray(value.points) &&
    value.points.every(isPoint)
  );
}

function isSuggestion(value: unknown): value is SymbolSuggestion {
  return (
    isRecord(value) &&
    typeof value.symbol === 'string' &&
    typeof value.name === 'string' &&
    (value.exchange === undefined || typeof value.exchange === 'string')
  );
}

function isSuggestionList(value: unknown): value is SymbolSuggestion[] {
  return Array.isArray(value) && value.every(isSuggestion);
}

/** Browser-side provider that talks to the local proxy in /server. */
export class HttpMarketDataProvider implements MarketDataProvider {
  constructor(
    private readonly baseUrl = '',
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  getQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
    return this.get(`/api/quote?symbol=${encodeURIComponent(symbol)}`, isQuote, signal);
  }

  getHistory(symbol: string, window: TimeWindow, signal?: AbortSignal): Promise<Series> {
    return this.get(
      `/api/history?symbol=${encodeURIComponent(symbol)}&window=${encodeURIComponent(window)}`,
      isSeries,
      signal,
    );
  }

  searchSymbols(query: string, signal?: AbortSignal): Promise<SymbolSuggestion[]> {
    return this.get(`/api/search?q=${encodeURIComponent(query)}`, isSuggestionList, signal);
  }

  private async get<T>(path: string, guard: (v: unknown) => v is T, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, { signal: combined });
    } catch (error) {
      if (signal?.aborted) throw error; // caller cancelled; let it propagate untouched
      throw new FinanceError('NETWORK', 'Request failed');
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new FinanceError('UPSTREAM_UNAVAILABLE', 'Unreadable response');
    }

    if (!response.ok) {
      const code = isRecord(body) && isRecord(body.error) ? body.error.code : undefined;
      throw new FinanceError(isFinanceErrorCode(code) ? code : 'UPSTREAM_UNAVAILABLE', 'Request rejected');
    }
    if (!guard(body)) {
      throw new FinanceError('UPSTREAM_UNAVAILABLE', 'Unexpected response shape');
    }
    return body;
  }
}
