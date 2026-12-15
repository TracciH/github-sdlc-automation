import { describe, expect, it } from 'vitest';
import { FinanceError } from '../src/domain/errors';
import { YahooMarketDataProvider, type YahooClient } from './yahooProvider';

const HOUR = 60 * 60_000;
const NOW = Date.UTC(2026, 0, 7, 20, 0, 0);

function client(overrides: Partial<YahooClient> = {}): YahooClient {
  return {
    quote: async () => ({
      regularMarketPrice: 230.5,
      regularMarketChange: 1.5,
      regularMarketChangePercent: 0.65,
      currency: 'USD',
    }),
    chart: async () => ({ quotes: [] }),
    search: async () => ({ quotes: [] }),
    ...overrides,
  };
}

describe('YahooMarketDataProvider.getQuote', () => {
  it('maps a Yahoo quote to the domain Quote', async () => {
    const provider = new YahooMarketDataProvider(client());
    expect(await provider.getQuote('ibm')).toEqual({
      symbol: 'IBM',
      price: 230.5,
      change: 1.5,
      changePercent: 0.65,
      currency: 'USD',
    });
  });

  it('rejects invalid symbols before calling upstream', async () => {
    let called = false;
    const provider = new YahooMarketDataProvider(
      client({
        quote: async () => {
          called = true;
          return {};
        },
      }),
    );
    await expect(provider.getQuote('<x>')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
    expect(called).toBe(false);
  });

  it('reports NO_DATA when Yahoo returns no price', async () => {
    const provider = new YahooMarketDataProvider(client({ quote: async () => ({}) }));
    await expect(provider.getQuote('IBM')).rejects.toMatchObject({ code: 'NO_DATA' });
  });

  it('maps upstream failures to a generic UPSTREAM_UNAVAILABLE', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        quote: async () => {
          throw new Error('socket hang up');
        },
      }),
    );
    await expect(provider.getQuote('IBM')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('maps "not found" upstream errors to INVALID_SYMBOL', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        chart: async () => {
          throw new Error('No data found, symbol may be delisted');
        },
      }),
    );
    await expect(provider.getHistory('ZZZZ', '7D')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
  });

  it('times out slow upstream calls', async () => {
    const provider = new YahooMarketDataProvider(
      client({ quote: () => new Promise(() => undefined) }),
      20,
    );
    await expect(provider.getQuote('IBM')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });
});

describe('YahooMarketDataProvider.getHistory', () => {
  it('drops null closes and sorts points', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        chart: async () => ({
          quotes: [
            { date: new Date(NOW - 1 * HOUR), close: 12 },
            { date: new Date(NOW - 3 * HOUR), close: null },
            { date: new Date(NOW - 2 * HOUR), close: 11 },
          ],
        }),
      }),
      1000,
      () => NOW,
    );
    const series = await provider.getHistory('IBM', '7D');
    expect(series.points).toEqual([
      { timestamp: NOW - 2 * HOUR, close: 11 },
      { timestamp: NOW - 1 * HOUR, close: 12 },
    ]);
  });

  it('keeps only the most recent session for the 1D window', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        chart: async () => ({
          quotes: [
            { date: new Date(NOW - 30 * HOUR), close: 1 }, // previous session
            { date: new Date(NOW - 2 * HOUR), close: 2 },
            { date: new Date(NOW - 1 * HOUR), close: 3 },
          ],
        }),
      }),
      1000,
      () => NOW,
    );
    const series = await provider.getHistory('IBM', '1D');
    expect(series.points.map((p) => p.close)).toEqual([2, 3]);
  });

  it('requests the expected interval per window', async () => {
    const intervals: string[] = [];
    const provider = new YahooMarketDataProvider(
      client({
        chart: async (_symbol, options) => {
          intervals.push(options.interval);
          return { quotes: [{ date: new Date(NOW), close: 1 }] };
        },
      }),
      1000,
      () => NOW,
    );
    await provider.getHistory('IBM', '1D');
    await provider.getHistory('IBM', '7D');
    await provider.getHistory('IBM', '1Q');
    expect(intervals).toEqual(['5m', '30m', '1d']);
  });

  it('reports NO_DATA for empty history', async () => {
    const provider = new YahooMarketDataProvider(client());
    await expect(provider.getHistory('IBM', '1Q')).rejects.toBeInstanceOf(FinanceError);
  });
});

describe('YahooMarketDataProvider.searchSymbols', () => {
  const equity = (symbol: string, longname?: string, shortname?: string, exchDisp = 'NASDAQ') => ({
    symbol,
    longname,
    shortname,
    exchDisp,
    quoteType: 'EQUITY',
  });

  it('maps equities and ETFs to suggestions, preferring the long name', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        search: async () => ({
          quotes: [
            equity('aapl', 'Apple Inc.', 'Apple'),
            equity('SPY', undefined, 'SPDR S&P 500', 'NYSE Arca'),
            { symbol: 'VFIAX', shortname: 'Vanguard 500', quoteType: 'MUTUALFUND' },
          ],
        }),
      }),
    );
    expect(await provider.searchSymbols('apple')).toEqual([
      { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' },
      { symbol: 'SPY', name: 'SPDR S&P 500', exchange: 'NYSE Arca' },
    ]);
  });

  it('skips entries that are not chartable tickers or have no type', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        search: async () => ({
          quotes: [
            equity('<x>', 'Bad'),
            { quoteType: 'EQUITY', longname: 'No symbol' },
            { symbol: 'NOTYPE', longname: 'No type' },
            equity('IBM', 'International Business Machines'),
          ],
        }),
      }),
    );
    expect((await provider.searchSymbols('ibm')).map((s) => s.symbol)).toEqual(['IBM']);
  });

  it('returns at most 8 suggestions', async () => {
    const quotes = Array.from({ length: 12 }, (_, i) => equity(`T${i}`, `Company ${i}`));
    const provider = new YahooMarketDataProvider(client({ search: async () => ({ quotes }) }));
    expect(await provider.searchSymbols('company')).toHaveLength(8);
  });

  it('returns an empty list when nothing matches', async () => {
    const provider = new YahooMarketDataProvider(client());
    expect(await provider.searchSymbols('zzzzzz')).toEqual([]);
  });

  it('rejects unusable queries before calling upstream', async () => {
    let called = false;
    const provider = new YahooMarketDataProvider(
      client({
        search: async () => {
          called = true;
          return { quotes: [] };
        },
      }),
    );
    await expect(provider.searchSymbols('a')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
    await expect(provider.searchSymbols('<script>')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
    expect(called).toBe(false);
  });

  it('maps upstream failures to a generic UPSTREAM_UNAVAILABLE', async () => {
    const provider = new YahooMarketDataProvider(
      client({
        search: async () => {
          throw new Error('socket hang up');
        },
      }),
    );
    await expect(provider.searchSymbols('apple')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('times out slow upstream calls', async () => {
    const provider = new YahooMarketDataProvider(client({ search: () => new Promise(() => undefined) }), 20);
    await expect(provider.searchSymbols('apple')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });
});
