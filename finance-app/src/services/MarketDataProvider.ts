import type { Quote, Series, TimeWindow } from '../domain/types';

/**
 * Contract between the UI and any market data source.
 * Implementations: MockMarketDataProvider (offline demo), HttpMarketDataProvider (local Yahoo proxy).
 */
export interface MarketDataProvider {
  /** True when data is synthetic; the UI shows a "demo data" badge. */
  readonly isDemo?: boolean;
  getQuote(symbol: string, signal?: AbortSignal): Promise<Quote>;
  getHistory(symbol: string, window: TimeWindow, signal?: AbortSignal): Promise<Series>;
}
