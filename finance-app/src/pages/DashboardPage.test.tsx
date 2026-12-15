import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FinanceError } from '../domain/errors';
import type { MarketDataProvider } from '../services/MarketDataProvider';
import { MockMarketDataProvider } from '../services/MockMarketDataProvider';
import { MarketDataProviderContext } from '../services/ProviderContext';
import { DashboardPage } from './DashboardPage';

// Recharts needs real layout sizes, which jsdom does not provide.
vi.mock('../components/charts/ComparisonChart', () => ({
  ComparisonChart: ({ symbols }: { symbols: readonly string[] }) => (
    <div data-testid="chart">{symbols.join(',')}</div>
  ),
}));

function renderPage(provider: MarketDataProvider) {
  return render(
    <MarketDataProviderContext provider={provider}>
      <DashboardPage />
    </MarketDataProviderContext>,
  );
}

describe('DashboardPage', () => {
  it('renders summary cards for IBM and competitors and the comparison chart', async () => {
    renderPage(new MockMarketDataProvider(0));

    expect(screen.getByRole('heading', { name: 'Market Dashboard' })).toBeInTheDocument();
    for (const name of ['IBM', 'Microsoft', 'Oracle', 'SAP', 'Salesforce']) {
      expect(await screen.findByRole('article', { name: `${name} summary` })).toBeInTheDocument();
    }
    expect(await screen.findByTestId('chart')).toHaveTextContent('IBM,MSFT,ORCL,SAP,CRM');
  });

  it('switches time windows', async () => {
    const user = userEvent.setup();
    renderPage(new MockMarketDataProvider(0));

    expect(screen.getByRole('tab', { name: 'Current day' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Last 7 days' }));

    expect(screen.getByRole('tab', { name: 'Last 7 days' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('region', { name: /Last 7 days/ })).toBeInTheDocument();
  });

  it('shows an error with retry when data fails, then recovers', async () => {
    const user = userEvent.setup();
    const working = new MockMarketDataProvider(0);
    let fail = true;
    const flaky: MarketDataProvider = {
      getQuote: (symbol, signal) => working.getQuote(symbol, signal),
      getHistory: (symbol, window, signal) =>
        fail
          ? Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down'))
          : working.getHistory(symbol, window, signal),
    };
    renderPage(flaky);

    const alert = await screen.findByText('Market data is temporarily unavailable.');
    expect(alert).toBeInTheDocument();

    fail = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.getByTestId('chart')).toBeInTheDocument());
    expect(screen.queryByText('Market data is temporarily unavailable.')).not.toBeInTheDocument();
  });

  it('still charts the companies that loaded when one fails', async () => {
    const working = new MockMarketDataProvider(0);
    const partial: MarketDataProvider = {
      getQuote: (symbol, signal) => working.getQuote(symbol, signal),
      getHistory: (symbol, window, signal) =>
        symbol === 'ORCL'
          ? Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down'))
          : working.getHistory(symbol, window, signal),
    };
    renderPage(partial);

    expect(await screen.findByText(/Could not load: ORCL/)).toBeInTheDocument();
    expect(await screen.findByTestId('chart')).toHaveTextContent('IBM,MSFT,SAP,CRM');
  });

  it('shows a demo badge only for demo data sources', async () => {
    const { unmount } = renderPage(new MockMarketDataProvider(0));
    expect(screen.getByText('Demo data')).toBeInTheDocument();
    await screen.findByTestId('chart');
    unmount();

    const live = new MockMarketDataProvider(0);
    renderPage({
      getQuote: live.getQuote.bind(live),
      getHistory: live.getHistory.bind(live),
    });
    expect(screen.queryByText('Demo data')).not.toBeInTheDocument();
    await screen.findByTestId('chart');
  });
});
