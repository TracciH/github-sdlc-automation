import YahooFinance from 'yahoo-finance2';
import type { YahooClient } from './yahooProvider';

function pickNumber(source: Record<string, unknown>, key: string): number | undefined {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function pickString(source: Record<string, unknown>, key: string): string | undefined {
  const value = source[key];
  return typeof value === 'string' ? value : undefined;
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
    async search(query, options) {
      const result = await yahoo.search(query, { quotesCount: options.quotesCount, newsCount: 0 });
      return {
        quotes: result.quotes.map((entry) => {
          // The library returns a union of result shapes; read only the fields we need, checked at runtime.
          const q: Record<string, unknown> = { ...entry };
          return {
            symbol: pickString(q, 'symbol'),
            shortname: pickString(q, 'shortname'),
            longname: pickString(q, 'longname'),
            exchDisp: pickString(q, 'exchDisp'),
            quoteType: pickString(q, 'quoteType'),
          };
        }),
      };
    },
  };
}
