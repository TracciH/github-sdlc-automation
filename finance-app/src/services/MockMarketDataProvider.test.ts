import { describe, expect, it } from 'vitest';
import { FinanceError } from '../domain/errors';
import { MockMarketDataProvider } from './MockMarketDataProvider';

describe('MockMarketDataProvider', () => {
  const provider = new MockMarketDataProvider(0);

  it('returns a normalized quote for a valid symbol', async () => {
    const quote = await provider.getQuote('ibm');
    expect(quote.symbol).toBe('IBM');
    expect(quote.price).toBeGreaterThan(0);
    expect(quote.currency).toBe('USD');
  });

  it('returns deterministic history per window', async () => {
    const a = await provider.getHistory('MSFT', '7D');
    const b = await provider.getHistory('MSFT', '7D');
    expect(a).toEqual(b);
    expect(a.window).toBe('7D');
    expect(a.points.length).toBeGreaterThan(1);
  });

  it('rejects invalid symbols', async () => {
    await expect(provider.getQuote('<bad>')).rejects.toBeInstanceOf(FinanceError);
    await expect(provider.getHistory('', '1D')).rejects.toBeInstanceOf(FinanceError);
  });

  it('aborts when the signal is aborted', async () => {
    const slow = new MockMarketDataProvider(1000);
    const controller = new AbortController();
    const pending = slow.getQuote('IBM', controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('MockMarketDataProvider.searchSymbols', () => {
  const provider = new MockMarketDataProvider(0);

  it('matches a ticker prefix', async () => {
    const result = await provider.searchSymbols('aap');
    expect(result.map((s) => s.symbol)).toEqual(['AAPL']);
  });

  it('matches part of a company name, case-insensitively', async () => {
    const result = await provider.searchSymbols('MICRO');
    expect(result[0]).toMatchObject({ symbol: 'MSFT', name: 'Microsoft Corporation' });
  });

  it('returns an empty list when nothing matches', async () => {
    expect(await provider.searchSymbols('zzzzzz')).toEqual([]);
  });

  it('rejects unusable queries', async () => {
    await expect(provider.searchSymbols('a')).rejects.toBeInstanceOf(FinanceError);
    await expect(provider.searchSymbols('<x>')).rejects.toBeInstanceOf(FinanceError);
  });

  it('aborts when the signal is aborted', async () => {
    const slow = new MockMarketDataProvider(1000);
    const controller = new AbortController();
    const pending = slow.searchSymbols('apple', controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
