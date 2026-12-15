// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { FinanceError } from '../src/domain/errors';
import type { MarketDataProvider } from '../src/services/MarketDataProvider';
import { createApp, type AppOptions } from './app';

const servers: Server[] = [];
const logs: Record<string, unknown>[] = [];

afterEach(async () => {
  logs.length = 0;
  await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
});

async function start(provider: MarketDataProvider, options: AppOptions = {}): Promise<string> {
  const server = createApp(provider, { ...options, log: (entry) => logs.push(entry) });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const okProvider: MarketDataProvider = {
  getQuote: async (symbol) => ({ symbol, price: 10, change: 1, changePercent: 10, currency: 'USD' }),
  getHistory: async (symbol, window) => ({ symbol, window, points: [{ timestamp: 1, close: 2 }] }),
};

describe('API server', () => {
  it('serves a quote', async () => {
    const base = await start(okProvider);
    const res = await fetch(`${base}/api/quote?symbol=ibm`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.json()).toMatchObject({ symbol: 'IBM', price: 10 });
  });

  it('serves history for a valid window', async () => {
    const base = await start(okProvider);
    const res = await fetch(`${base}/api/history?symbol=MSFT&window=7D`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ symbol: 'MSFT', window: '7D' });
  });

  it.each([
    '/api/quote?symbol=%3Cscript%3E',
    '/api/quote',
    '/api/history?symbol=IBM&window=BAD',
    '/api/history?symbol=IBM',
  ])('rejects invalid input with a generic 400: %s', async (path) => {
    const base = await start(okProvider);
    const res = await fetch(`${base}${path}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: 'INVALID_SYMBOL', message: 'Invalid request' } });
  });

  it('returns 404 for unknown routes', async () => {
    const base = await start(okProvider);
    expect((await fetch(`${base}/api/other?symbol=IBM`)).status).toBe(404);
  });

  it('rejects non-GET methods', async () => {
    const base = await start(okProvider);
    const res = await fetch(`${base}/api/quote?symbol=IBM`, { method: 'POST' });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET');
  });

  it('hides upstream error details from clients but logs them server-side', async () => {
    const failing: MarketDataProvider = {
      ...okProvider,
      getQuote: async () => {
        throw new FinanceError('UPSTREAM_UNAVAILABLE', 'secret-internal-host:5432 refused');
      },
    };
    const base = await start(failing);
    const res = await fetch(`${base}/api/quote?symbol=IBM`);
    const text = await res.text();
    expect(res.status).toBe(502);
    expect(text).not.toContain('secret-internal-host');
    expect(JSON.parse(text)).toEqual({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Upstream unavailable' } });
    expect(JSON.stringify(logs)).toContain('secret-internal-host');
  });

  it('hides unexpected errors behind a generic 502', async () => {
    const crashing: MarketDataProvider = {
      ...okProvider,
      getQuote: async () => {
        throw new TypeError('boom at /srv/app/index.js:42');
      },
    };
    const base = await start(crashing);
    const res = await fetch(`${base}/api/quote?symbol=IBM`);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('/srv/app');
  });

  it('rate limits excessive requests', async () => {
    const base = await start(okProvider, { rateLimit: { limit: 2, windowMs: 60_000 } });
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) {
      statuses.push((await fetch(`${base}/api/quote?symbol=IBM`)).status);
    }
    expect(statuses).toEqual([200, 200, 429]);
  });
});
