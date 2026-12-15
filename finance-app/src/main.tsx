import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { HttpMarketDataProvider } from './services/HttpMarketDataProvider';
import { MockMarketDataProvider } from './services/MockMarketDataProvider';
import { MarketDataProviderContext } from './services/ProviderContext';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

// `npm run dev:mock` (mode "mock") or VITE_DATA_SOURCE=mock selects offline demo data;
// anything else uses the local Yahoo proxy.
const useMock = import.meta.env.MODE === 'mock' || import.meta.env.VITE_DATA_SOURCE === 'mock';
const provider = useMock ? new MockMarketDataProvider() : new HttpMarketDataProvider();

createRoot(root).render(
  <StrictMode>
    <MarketDataProviderContext provider={provider}>
      <App />
    </MarketDataProviderContext>
  </StrictMode>,
);
