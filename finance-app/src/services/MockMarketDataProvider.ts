import { FinanceError } from '../domain/errors';
import { validateSymbol } from '../domain/metrics';
import type { PricePoint, Quote, Series, TimeWindow } from '../domain/types';
import type { MarketDataProvider } from './MarketDataProvider';

const POINTS: Record<TimeWindow, { count: number; stepMs: number }> = {
  '1D': { count: 78, stepMs: 5 * 60_000 },
  '7D': { count: 7 * 8, stepMs: 60 * 60_000 },
  '1Q': { count: 63, stepMs: 24 * 60 * 60_000 },
};

const BASE_PRICE: Record<string, number> = {
  IBM: 230,
  MSFT: 420,
  ORCL: 170,
  SAP: 260,
  CRM: 300,
};

/** Deterministic string hash so the same symbol always yields the same demo data. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function generatePoints(symbol: string, window: TimeWindow): PricePoint[] {
  const { count, stepMs } = POINTS[window];
  const base = BASE_PRICE[symbol] ?? 100 + (hash(symbol) % 200);
  const seed = hash(`${symbol}:${window}`);
  const end = Date.UTC(2026, 0, 2, 21, 0, 0);
  const points: PricePoint[] = [];
  for (let i = 0; i < count; i++) {
    const wave = Math.sin((i + (seed % 17)) / 5) * 0.02 + Math.cos((i + (seed % 11)) / 11) * 0.015;
    const drift = ((seed % 7) - 3) * 0.001 * (i / count);
    points.push({
      timestamp: end - (count - 1 - i) * stepMs,
      close: Number((base * (1 + wave + drift)).toFixed(2)),
    });
  }
  return points;
}

/** Offline, deterministic data source for demos, tests and local development. */
export class MockMarketDataProvider implements MarketDataProvider {
  readonly isDemo = true;

  constructor(private readonly latencyMs = 150) {}

  private async delay(signal?: AbortSignal): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, this.latencyMs);
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }

  async getQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
    const valid = validateSymbol(symbol);
    await this.delay(signal);
    const points = generatePoints(valid, '1D');
    const first = points[0];
    const last = points[points.length - 1];
    if (!first || !last) throw new FinanceError('NO_DATA', 'No data');
    const change = last.close - first.close;
    return {
      symbol: valid,
      price: last.close,
      change: Number(change.toFixed(2)),
      changePercent: Number(((change / first.close) * 100).toFixed(2)),
      currency: 'USD',
    };
  }

  async getHistory(symbol: string, window: TimeWindow, signal?: AbortSignal): Promise<Series> {
    const valid = validateSymbol(symbol);
    await this.delay(signal);
    return { symbol: valid, window, points: generatePoints(valid, window) };
  }
}
