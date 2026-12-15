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
