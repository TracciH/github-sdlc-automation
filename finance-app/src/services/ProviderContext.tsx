import { createContext, useContext, type ReactNode } from 'react';
import type { MarketDataProvider } from './MarketDataProvider';
import { MockMarketDataProvider } from './MockMarketDataProvider';

const defaultProvider = new MockMarketDataProvider();

const ProviderContext = createContext<MarketDataProvider>(defaultProvider);

export function MarketDataProviderContext({
  provider,
  children,
}: {
  provider: MarketDataProvider;
  children: ReactNode;
}) {
  return <ProviderContext.Provider value={provider}>{children}</ProviderContext.Provider>;
}

export function useMarketData(): MarketDataProvider {
  return useContext(ProviderContext);
}
