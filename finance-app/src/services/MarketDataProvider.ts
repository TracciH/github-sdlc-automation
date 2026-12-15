import type { Quote, Series, SymbolSuggestion, TimeWindow } from '../domain/types';

/**
 * Contract between the UI and any market data source.
 * Implementations: MockMarketDataProvider (offline demo), HttpMarketDataProvider (local Yahoo proxy).
 */
export interface MarketDataProvider {
  /** True when data is synthetic; the UI shows a "demo data" badge. */
  readonly isDemo?: boolean;
  getQuote(symbol: string, signal?: AbortSignal): Promise<Quote>;
  getHistory(symbol: string, window: TimeWindow, signal?: AbortSignal): Promise<Series>;
  /**
   * Companies matching part of a name or ticker, best match first (at most MAX_SUGGESTIONS).
   * An empty array means "no matches"; failures reject with a FinanceError.
   */
  searchSymbols(query: string, signal?: AbortSignal): Promise<SymbolSuggestion[]>;
}
