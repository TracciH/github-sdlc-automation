import { FinanceError } from '../src/domain/errors';
import { MAX_SUGGESTIONS, normalizePoints, validateSearchQuery, validateSymbol } from '../src/domain/metrics';
import type { PricePoint, Quote, Series, SymbolSuggestion, TimeWindow } from '../src/domain/types';
import type { MarketDataProvider } from '../src/services/MarketDataProvider';

/** The small slice of yahoo-finance2 this app uses; lets tests inject a fake. */
export interface YahooClient {
  quote(symbol: string): Promise<{
    regularMarketPrice?: number;
    regularMarketChange?: number;
    regularMarketChangePercent?: number;
    currency?: string;
  }>;
  chart(
    symbol: string,
    options: { period1: Date; period2: Date; interval: '5m' | '30m' | '1d'; includePrePost: boolean },
  ): Promise<{ quotes: Array<{ date: Date; close: number | null }> }>;
  search(
    query: string,
    options: { quotesCount: number },
  ): Promise<{
    quotes: Array<{
      symbol?: string;
      shortname?: string;
      longname?: string;
      exchDisp?: string;
      quoteType?: string;
    }>;
  }>;
}

/** Instrument types the dashboard can chart as a company. */
const SEARCHABLE_TYPES: readonly string[] = ['EQUITY', 'ETF'];

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

const WINDOW_QUERY: Record<TimeWindow, { lookbackMs: number; interval: '5m' | '30m' | '1d' }> = {
  // Look back several days so weekends and holidays still contain a trading session.
  '1D': { lookbackMs: 5 * DAY, interval: '5m' },
  '7D': { lookbackMs: 7 * DAY, interval: '30m' },
  '1Q': { lookbackMs: 92 * DAY, interval: '1d' },
};

/** A regular session is ~6.5h and sessions are >17h apart, so 12h isolates the latest one. */
const LAST_SESSION_MS = 12 * HOUR;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'Upstream timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function mapUpstreamError(error: unknown): FinanceError {
  if (error instanceof FinanceError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/not found|no data found|symbol may be delisted/i.test(message)) {
    return new FinanceError('INVALID_SYMBOL', 'Symbol not found upstream');
  }
  return new FinanceError('UPSTREAM_UNAVAILABLE', message);
}

/** Server-side MarketDataProvider backed by Yahoo Finance. Never imported by browser code. */
export class YahooMarketDataProvider implements MarketDataProvider {
  constructor(
    private readonly client: YahooClient,
    private readonly timeoutMs = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  async getQuote(symbol: string): Promise<Quote> {
    const valid = validateSymbol(symbol);
    try {
      const q = await withTimeout(this.client.quote(valid), this.timeoutMs);
      if (typeof q?.regularMarketPrice !== 'number') {
        throw new FinanceError('NO_DATA', 'No price available');
      }
      return {
        symbol: valid,
        price: q.regularMarketPrice,
        change: q.regularMarketChange ?? 0,
        changePercent: q.regularMarketChangePercent ?? 0,
        currency: q.currency ?? 'USD',
      };
    } catch (error) {
      throw mapUpstreamError(error);
    }
  }

  async getHistory(symbol: string, window: TimeWindow): Promise<Series> {
    const valid = validateSymbol(symbol);
    const { lookbackMs, interval } = WINDOW_QUERY[window];
    const end = this.now();
    try {
      const result = await withTimeout(
        this.client.chart(valid, {
          period1: new Date(end - lookbackMs),
          period2: new Date(end),
          interval,
          includePrePost: false, // regular trading hours only, so "current day" is one clean session
        }),
        this.timeoutMs,
      );
      const raw: PricePoint[] = result.quotes.flatMap((q) =>
        typeof q.close === 'number' ? [{ timestamp: q.date.getTime(), close: q.close }] : [],
      );
      let points = normalizePoints(raw);
      if (window === '1D') {
        const last = points.at(-1);
        if (last) points = points.filter((p) => p.timestamp >= last.timestamp - LAST_SESSION_MS);
      }
      if (points.length === 0) throw new FinanceError('NO_DATA', 'No history available');
      return { symbol: valid, window, points };
    } catch (error) {
      throw mapUpstreamError(error);
    }
  }

  async searchSymbols(query: string): Promise<SymbolSuggestion[]> {
    const valid = validateSearchQuery(query);
    try {
      const result = await withTimeout(this.client.search(valid, { quotesCount: MAX_SUGGESTIONS * 2 }), this.timeoutMs);
      const suggestions: SymbolSuggestion[] = [];
      for (const q of result.quotes) {
        const symbol = typeof q.symbol === 'string' ? q.symbol.toUpperCase() : '';
        if (!q.quoteType || !SEARCHABLE_TYPES.includes(q.quoteType)) continue;
        try {
          validateSymbol(symbol);
        } catch {
          continue; // not a ticker this app can chart
        }
        suggestions.push({
          symbol,
          name: q.longname ?? q.shortname ?? symbol,
          ...(q.exchDisp ? { exchange: q.exchDisp } : {}),
        });
        if (suggestions.length === MAX_SUGGESTIONS) break;
      }
      return suggestions;
    } catch (error) {
      throw mapUpstreamError(error);
    }
  }
}
