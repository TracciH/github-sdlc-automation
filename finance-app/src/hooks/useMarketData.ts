import { useCallback } from 'react';
import type { Quote, Series, TimeWindow } from '../domain/types';
import { useMarketData } from '../services/ProviderContext';
import { useAsync } from './useAsync';

export interface HistoriesResult {
  series: Series[];
  /** Symbols that could not be loaded; the rest are still usable. */
  failed: string[];
}

export function useQuote(symbol: string) {
  const provider = useMarketData();
  const loader = useCallback((signal: AbortSignal) => provider.getQuote(symbol, signal), [provider, symbol]);
  return useAsync<Quote>(loader);
}

export function useHistory(symbol: string, window: TimeWindow) {
  const provider = useMarketData();
  const loader = useCallback(
    (signal: AbortSignal) => provider.getHistory(symbol, window, signal),
    [provider, symbol, window],
  );
  return useAsync<Series>(loader);
}

/**
 * Loads history for several symbols at once. Individual failures are reported in `failed`;
 * the hook only errors when every symbol fails.
 */
export function useHistories(symbols: readonly string[], window: TimeWindow) {
  const provider = useMarketData();
  const key = symbols.join(',');
  const loader = useCallback(async (signal: AbortSignal): Promise<HistoriesResult> => {
    const list = key.split(',');
    const results = await Promise.allSettled(list.map((s) => provider.getHistory(s, window, signal)));
    const series: Series[] = [];
    const failed: string[] = [];
    let firstError: unknown;
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        series.push(result.value);
      } else {
        failed.push(list[i] ?? '');
        firstError ??= result.reason;
      }
    });
    if (series.length === 0) throw firstError;
    return { series, failed };
  }, [provider, key, window]);
  return useAsync<HistoriesResult>(loader);
}
