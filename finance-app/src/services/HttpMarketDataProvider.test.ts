import { describe, expect, it, vi } from 'vitest';
import { FinanceError } from '../domain/errors';
import { HttpMarketDataProvider } from './HttpMarketDataProvider';

const quote = { symbol: 'IBM', price: 10, change: 1, changePercent: 10, currency: 'USD' };
const series = { symbol: 'IBM', window: '7D', points: [{ timestamp: 1, close: 2 }] };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function provider(fetchImpl: typeof fetch) {
  return new HttpMarketDataProvider('', fetchImpl);
}

describe('HttpMarketDataProvider', () => {
  it('requests the quote endpoint with an encoded symbol', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(quote));
    expect(await provider(fetchMock).getQuote('IBM')).toEqual(quote);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/quote?symbol=IBM');
  });

  it('requests history with symbol and window', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(series));
    expect(await provider(fetchMock).getHistory('IBM', '7D')).toEqual(series);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/history?symbol=IBM&window=7D');
  });

  it('maps API error codes to FinanceError', async () => {
    const fetchMock = async () => jsonResponse({ error: { code: 'INVALID_SYMBOL', message: 'Invalid request' } }, 400);
    await expect(provider(fetchMock).getQuote('IBM')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
  });

  it('treats unknown error bodies as UPSTREAM_UNAVAILABLE', async () => {
    const fetchMock = async () => new Response('<html>oops</html>', { status: 500 });
    await expect(provider(fetchMock).getQuote('IBM')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('rejects responses with an unexpected shape', async () => {
    const fetchMock = async () => jsonResponse({ symbol: 'IBM', price: 'ten' });
    await expect(provider(fetchMock).getQuote('IBM')).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('maps network failures to NETWORK', async () => {
    const fetchMock = async () => {
      throw new TypeError('Failed to fetch');
    };
    const error = await provider(fetchMock).getQuote('IBM').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FinanceError);
    expect(error).toMatchObject({ code: 'NETWORK' });
  });

  it('lets caller aborts propagate unchanged', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = async (_url: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return jsonResponse(quote);
    };
    await expect(provider(fetchMock).getQuote('IBM', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('HttpMarketDataProvider.searchSymbols', () => {
  const suggestions = [
    { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' },
    { symbol: 'APLE', name: 'Apple Hospitality REIT' },
  ];

  it('requests the search endpoint with an encoded query', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(suggestions));
    expect(await provider(fetchMock).searchSymbols('at&t corp')).toEqual(suggestions);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/search?q=at%26t%20corp');
  });

  it('returns an empty list when nothing matches', async () => {
    expect(await provider(async () => jsonResponse([])).searchSymbols('zzzz')).toEqual([]);
  });

  it('rejects responses with an unexpected shape', async () => {
    await expect(
      provider(async () => jsonResponse([{ symbol: 'AAPL' }])).searchSymbols('apple'),
    ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
    await expect(provider(async () => jsonResponse({ quotes: [] })).searchSymbols('apple')).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
    });
  });

  it('maps API error codes to FinanceError', async () => {
    const fetchMock = async () => jsonResponse({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }, 429);
    await expect(provider(fetchMock).searchSymbols('apple')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('maps network failures to NETWORK', async () => {
    const fetchMock = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(provider(fetchMock).searchSymbols('apple')).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
