import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { FinanceError, type FinanceErrorCode } from '../src/domain/errors';
import { validateSearchQuery, validateSymbol } from '../src/domain/metrics';
import type { TimeWindow } from '../src/domain/types';
import type { MarketDataProvider } from '../src/services/MarketDataProvider';
import { createRateLimiter } from './rateLimit';

const STATUS_BY_CODE: Record<FinanceErrorCode, number> = {
  INVALID_SYMBOL: 400,
  NO_DATA: 404,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 502,
  NETWORK: 502,
};

const GENERIC_MESSAGE: Record<FinanceErrorCode, string> = {
  INVALID_SYMBOL: 'Invalid request',
  NO_DATA: 'No data available',
  RATE_LIMITED: 'Too many requests',
  UPSTREAM_UNAVAILABLE: 'Upstream unavailable',
  NETWORK: 'Upstream unavailable',
};

const WINDOWS: readonly TimeWindow[] = ['1D', '7D', '1Q'];

export interface AppOptions {
  rateLimit?: { limit: number; windowMs: number };
  log?: (entry: Record<string, unknown>) => void;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

function sendError(res: ServerResponse, code: FinanceErrorCode): void {
  sendJson(res, STATUS_BY_CODE[code], { error: { code, message: GENERIC_MESSAGE[code] } });
}

async function route(provider: MarketDataProvider, req: IncomingMessage): Promise<unknown> {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/api/search') {
    return provider.searchSymbols(validateSearchQuery(url.searchParams.get('q') ?? ''));
  }

  const symbol = validateSymbol(url.searchParams.get('symbol') ?? '');

  if (url.pathname === '/api/quote') {
    return provider.getQuote(symbol);
  }
  if (url.pathname === '/api/history') {
    const window = url.searchParams.get('window') ?? '';
    if (!(WINDOWS as readonly string[]).includes(window)) {
      throw new FinanceError('INVALID_SYMBOL', 'Invalid window');
    }
    return provider.getHistory(symbol, window as TimeWindow);
  }
  throw new FinanceError('NO_DATA', 'Unknown route');
}

/** Builds (but does not start) the API server. */
export function createApp(provider: MarketDataProvider, options: AppOptions = {}): Server {
  const allow = createRateLimiter(options.rateLimit?.limit ?? 120, options.rateLimit?.windowMs ?? 60_000);
  const log = options.log ?? ((entry) => console.log(JSON.stringify(entry)));

  return createServer((req, res) => {
    void (async () => {
      const started = Date.now();
      let status = 200;
      try {
        if (req.method !== 'GET') {
          status = 405;
          res.setHeader('Allow', 'GET');
          sendJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Invalid request' } });
          return;
        }
        if (!allow(req.socket.remoteAddress ?? 'unknown')) {
          status = 429;
          sendError(res, 'RATE_LIMITED');
          return;
        }
        const body = await route(provider, req);
        sendJson(res, 200, body);
      } catch (error) {
        const code: FinanceErrorCode = error instanceof FinanceError ? error.code : 'UPSTREAM_UNAVAILABLE';
        status = STATUS_BY_CODE[code];
        if (!(error instanceof FinanceError) || code === 'UPSTREAM_UNAVAILABLE') {
          // Detail stays server-side; the client only gets the generic body.
          log({
            level: 'error',
            msg: 'request failed',
            code,
            detail: error instanceof Error ? error.message : 'unknown',
          });
        }
        sendError(res, code);
      } finally {
        log({
          level: 'info',
          msg: 'request',
          method: req.method,
          path: (req.url ?? '').split('?')[0],
          status,
          ms: Date.now() - started,
        });
      }
    })();
  });
}
