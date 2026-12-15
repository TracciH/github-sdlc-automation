import { render, screen, waitFor, within } from '@testing-library/react';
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
    <div data-testid="chart" data-symbols={symbols.join(',')}>
      {symbols.join(',')}
    </div>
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

describe('DashboardPage: user-selected company chart', () => {
  function spyProvider(overrides: Partial<MarketDataProvider> = {}) {
    const working = new MockMarketDataProvider(0);
    const getHistory = vi.fn<MarketDataProvider['getHistory']>((symbol, window, signal) =>
      working.getHistory(symbol, window, signal),
    );
    const provider: MarketDataProvider = {
      getQuote: (symbol, signal) => working.getQuote(symbol, signal),
      getHistory,
      ...overrides,
    };
    return { provider, getHistory };
  }

  async function chartSymbol(user: ReturnType<typeof userEvent.setup>, symbol: string) {
    await user.type(screen.getByLabelText('Ticker symbol'), symbol);
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
  }

  it('shows a new chart for a valid symbol and keeps the existing dashboards', async () => {
    const user = userEvent.setup();
    const { provider } = spyProvider();
    renderPage(provider);

    await chartSymbol(user, 'aapl');

    const panel = await screen.findByRole('region', { name: 'AAPL price' });
    expect(await within(panel).findByTestId('chart')).toHaveAttribute('data-symbols', 'AAPL');
    expect(screen.getByRole('region', { name: /Current day — relative movement/ })).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: 'IBM summary' })).toBeInTheDocument();
  });

  it('shows a loading state while the symbol data is retrieved', async () => {
    const user = userEvent.setup();
    const working = new MockMarketDataProvider(0);
    const { provider } = spyProvider({
      getHistory: (symbol, window, signal) =>
        symbol === 'AAPL' ? new Promise(() => undefined) : working.getHistory(symbol, window, signal),
    });
    renderPage(provider);

    await chartSymbol(user, 'AAPL');

    const panel = await screen.findByRole('region', { name: 'AAPL price' });
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading');
  });

  it('rejects malformed input without calling the data service', async () => {
    const user = userEvent.setup();
    const { provider, getHistory } = spyProvider();
    renderPage(provider);
    await screen.findByTestId('chart');
    const callsBefore = getHistory.mock.calls.length;

    await chartSymbol(user, '<script>');

    expect(screen.getByRole('alert')).toHaveTextContent('not a valid ticker symbol');
    expect(screen.queryByRole('region', { name: /price$/ })).not.toBeInTheDocument();
    expect(getHistory.mock.calls.length).toBe(callsBefore);
  });

  it('shows an error for a symbol the data source does not know, leaving other charts intact', async () => {
    const user = userEvent.setup();
    const working = new MockMarketDataProvider(0);
    const { provider } = spyProvider({
      getHistory: (symbol, window, signal) =>
        symbol === 'ZZZZ'
          ? Promise.reject(new FinanceError('INVALID_SYMBOL', 'unknown'))
          : working.getHistory(symbol, window, signal),
    });
    renderPage(provider);

    await chartSymbol(user, 'zzzz');

    const panel = await screen.findByRole('region', { name: 'ZZZZ price' });
    expect(await within(panel).findByText('That ticker symbol is not valid.')).toBeInTheDocument();
    expect(await screen.findByTestId('chart')).toHaveTextContent('IBM,MSFT,ORCL,SAP,CRM');
  });

  it('shows an unavailable error with Retry, then recovers', async () => {
    const user = userEvent.setup();
    const working = new MockMarketDataProvider(0);
    let fail = true;
    const { provider } = spyProvider({
      getHistory: (symbol, window, signal) =>
        symbol === 'AAPL' && fail
          ? Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down'))
          : working.getHistory(symbol, window, signal),
    });
    renderPage(provider);

    await chartSymbol(user, 'AAPL');
    const panel = await screen.findByRole('region', { name: 'AAPL price' });
    expect(await within(panel).findByText('Market data is temporarily unavailable.')).toBeInTheDocument();

    fail = false;
    await user.click(within(panel).getByRole('button', { name: 'Retry' }));
    expect(await within(panel).findByTestId('chart')).toHaveAttribute('data-symbols', 'AAPL');
  });

  it('follows the selected time window', async () => {
    const user = userEvent.setup();
    const { provider, getHistory } = spyProvider();
    renderPage(provider);

    await chartSymbol(user, 'AAPL');
    await screen.findByRole('region', { name: 'AAPL price' });
    await user.click(screen.getByRole('tab', { name: 'Last 7 days' }));

    await waitFor(() => expect(getHistory).toHaveBeenCalledWith('AAPL', '7D', expect.anything()));
    expect(within(screen.getByRole('region', { name: 'AAPL price' })).getByText('Last 7 days')).toBeInTheDocument();
  });

  it('replaces the chart when another symbol is chosen and removes it on Clear', async () => {
    const user = userEvent.setup();
    const { provider } = spyProvider();
    renderPage(provider);

    await chartSymbol(user, 'AAPL');
    await screen.findByRole('region', { name: 'AAPL price' });

    const input = screen.getByLabelText('Ticker symbol');
    await user.clear(input);
    await user.type(input, 'nvda{Enter}');
    expect(await screen.findByRole('region', { name: 'NVDA price' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'AAPL price' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('region', { name: 'NVDA price' })).not.toBeInTheDocument();
  });
});
