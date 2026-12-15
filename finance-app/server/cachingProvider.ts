import type { Quote, Series, SymbolSuggestion, TimeWindow } from '../src/domain/types';
import type { MarketDataProvider } from '../src/services/MarketDataProvider';
import { TtlCache } from './cache';

export interface CacheTtls {
  quote: number;
  search: number;
  '1D': number;
  '7D': number;
  '1Q': number;
}

export const DEFAULT_TTLS: CacheTtls = {
  quote: 30_000,
  search: 10 * 60_000,
  '1D': 30_000,
  '7D': 5 * 60_000,
  '1Q': 60 * 60_000,
};

type Cacheable = Quote | Series | SymbolSuggestion[];

/**
 * Decorates a provider with a TTL cache. If the upstream call fails and an
 * expired value exists, the stale value is served instead of an error.
 */
export class CachingMarketDataProvider implements MarketDataProvider {
  private readonly cache: TtlCache<Cacheable>;

  constructor(
    private readonly inner: MarketDataProvider,
    private readonly ttls: CacheTtls = DEFAULT_TTLS,
    now: () => number = Date.now,
  ) {
    this.cache = new TtlCache<Cacheable>(500, now);
  }

  getQuote(symbol: string): Promise<Quote> {
    return this.cached(`quote:${symbol.toUpperCase()}`, this.ttls.quote, () => this.inner.getQuote(symbol));
  }

  getHistory(symbol: string, window: TimeWindow): Promise<Series> {
    return this.cached(`history:${symbol.toUpperCase()}:${window}`, this.ttls[window], () =>
      this.inner.getHistory(symbol, window),
    );
  }

  searchSymbols(query: string): Promise<SymbolSuggestion[]> {
    const key = `search:${query.trim().replace(/\s+/g, ' ').toLowerCase()}`;
    return this.cached(key, this.ttls.search, () => this.inner.searchSymbols(query));
  }

  private async cached<T extends Cacheable>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const fresh = this.cache.getFresh(key);
    if (fresh) return fresh as T;
    try {
      const value = await load();
      this.cache.set(key, value, ttlMs);
      return value;
    } catch (error) {
      const stale = this.cache.getStale(key);
      if (stale) return stale as T;
      throw error;
    }
  }
}
