import { describe, expect, it } from 'vitest';
import { FinanceError } from '../src/domain/errors';
import type { Quote, Series, SymbolSuggestion } from '../src/domain/types';
import type { MarketDataProvider } from '../src/services/MarketDataProvider';
import { CachingMarketDataProvider, DEFAULT_TTLS } from './cachingProvider';
import { TtlCache } from './cache';
import { createRateLimiter } from './rateLimit';

const quote: Quote = { symbol: 'IBM', price: 1, change: 0, changePercent: 0, currency: 'USD' };
const series: Series = { symbol: 'IBM', window: '7D', points: [{ timestamp: 1, close: 1 }] };
const suggestions: SymbolSuggestion[] = [{ symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' }];

function countingProvider(options: { failAfter?: number } = {}) {
  const calls = { quote: 0, history: 0, search: 0 };
  const provider: MarketDataProvider = {
    async getQuote() {
      calls.quote++;
      if (options.failAfter !== undefined && calls.quote > options.failAfter) {
        throw new FinanceError('UPSTREAM_UNAVAILABLE', 'down');
      }
      return quote;
    },
    async getHistory() {
      calls.history++;
      return series;
    },
    async searchSymbols() {
      calls.search++;
      if (options.failAfter !== undefined && calls.search > options.failAfter) {
        throw new FinanceError('UPSTREAM_UNAVAILABLE', 'down');
      }
      return suggestions;
    },
  };
  return { provider, calls };
}

describe('TtlCache', () => {
  it('expires entries but keeps them readable as stale', () => {
    let time = 0;
    const cache = new TtlCache<string>(10, () => time);
    cache.set('a', 'v', 100);
    expect(cache.getFresh('a')).toBe('v');
    time = 101;
    expect(cache.getFresh('a')).toBeUndefined();
    expect(cache.getStale('a')).toBe('v');
  });

  it('evicts the oldest entry beyond the size cap', () => {
    const cache = new TtlCache<number>(2);
    cache.set('a', 1, 1000);
    cache.set('b', 2, 1000);
    cache.set('c', 3, 1000);
    expect(cache.getStale('a')).toBeUndefined();
    expect(cache.getStale('c')).toBe(3);
  });
});

describe('CachingMarketDataProvider', () => {
  it('serves repeat requests from cache within the TTL', async () => {
    const { provider, calls } = countingProvider();
    const cached = new CachingMarketDataProvider(provider, DEFAULT_TTLS, () => 0);
    await cached.getHistory('ibm', '7D');
    await cached.getHistory('IBM', '7D');
    expect(calls.history).toBe(1);
  });

  it('refetches after the TTL and serves stale data when upstream fails', async () => {
    let time = 0;
    const { provider, calls } = countingProvider({ failAfter: 1 });
    const cached = new CachingMarketDataProvider(provider, DEFAULT_TTLS, () => time);

    expect(await cached.getQuote('IBM')).toEqual(quote);
    time = DEFAULT_TTLS.quote + 1;
    expect(await cached.getQuote('IBM')).toEqual(quote); // upstream failed, stale served
    expect(calls.quote).toBe(2);
  });

  it('propagates errors when nothing is cached', async () => {
    const { provider } = countingProvider({ failAfter: 0 });
    const cached = new CachingMarketDataProvider(provider);
    await expect(cached.getQuote('IBM')).rejects.toBeInstanceOf(FinanceError);
  });

  it('caches searches regardless of case and spacing', async () => {
    const { provider, calls } = countingProvider();
    const cached = new CachingMarketDataProvider(provider, DEFAULT_TTLS, () => 0);
    await cached.searchSymbols('Apple Inc');
    await cached.searchSymbols('  apple   inc ');
    expect(calls.search).toBe(1);
  });

  it('serves a stale search when upstream fails after the TTL', async () => {
    let time = 0;
    const { provider, calls } = countingProvider({ failAfter: 1 });
    const cached = new CachingMarketDataProvider(provider, DEFAULT_TTLS, () => time);
    expect(await cached.searchSymbols('apple')).toEqual(suggestions);
    time = DEFAULT_TTLS.search + 1;
    expect(await cached.searchSymbols('apple')).toEqual(suggestions);
    expect(calls.search).toBe(2);
  });
});

describe('createRateLimiter', () => {
  it('blocks after the limit and resets after the window', () => {
    let time = 0;
    const allow = createRateLimiter(2, 1000, () => time);
    expect([allow('k'), allow('k'), allow('k')]).toEqual([true, true, false]);
    expect(allow('other')).toBe(true);
    time = 1001;
    expect(allow('k')).toBe(true);
  });
});
