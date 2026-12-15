import YahooFinance from 'yahoo-finance2';
import type { YahooClient } from './yahooProvider';

function pickNumber(source: Record<string, unknown>, key: string): number | undefined {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Adapts the yahoo-finance2 library to the narrow YahooClient interface. */
export function createYahooClient(): YahooClient {
  const yahoo = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
  return {
    async quote(symbol) {
      // The library returns a union of quote shapes; read only the fields we need, checked at runtime.
      const q: Record<string, unknown> = { ...(await yahoo.quote(symbol)) };
      return {
        regularMarketPrice: pickNumber(q, 'regularMarketPrice'),
        regularMarketChange: pickNumber(q, 'regularMarketChange'),
        regularMarketChangePercent: pickNumber(q, 'regularMarketChangePercent'),
        currency: typeof q.currency === 'string' ? q.currency : undefined,
      };
    },
    chart: (symbol, options) => yahoo.chart(symbol, options),
  };
}
