/**
 * Manual smoke test against the REAL Yahoo Finance service.
 * Not part of CI (the network and Yahoo's unofficial API are not reliable enough).
 * Usage: npm run smoke:live
 */
import { COMPANIES } from '../src/config/companies';
import { TIME_WINDOWS } from '../src/domain/timeWindows';
import { createYahooClient } from '../server/yahooClient';
import { YahooMarketDataProvider } from '../server/yahooProvider';

const provider = new YahooMarketDataProvider(createYahooClient());
let failures = 0;

for (const { symbol } of COMPANIES) {
  try {
    const quote = await provider.getQuote(symbol);
    console.log(`${symbol} quote: ${quote.price} ${quote.currency} (${quote.changePercent.toFixed(2)}%)`);
  } catch (error) {
    failures++;
    console.error(`${symbol} quote FAILED:`, error instanceof Error ? error.message : error);
  }
  for (const { id } of TIME_WINDOWS) {
    try {
      const series = await provider.getHistory(symbol, id);
      console.log(`${symbol} ${id}: ${series.points.length} points`);
    } catch (error) {
      failures++;
      console.error(`${symbol} ${id} FAILED:`, error instanceof Error ? error.message : error);
    }
  }
}

console.log(failures === 0 ? 'Smoke test passed.' : `Smoke test finished with ${failures} failure(s).`);
process.exit(failures === 0 ? 0 : 1);
