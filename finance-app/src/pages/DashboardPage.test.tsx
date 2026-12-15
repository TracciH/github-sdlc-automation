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
      searchSymbols: (query, signal) => working.searchSymbols(query, signal),
      getHistory: (symbol, window, signal) =>
        fail
          ? Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down'))
          : working.getHistory(symbol, window, signal),
    };
    renderPage(flaky);

    // The comparison chart and the ranking table share one load, so both show the error.
    const chartPanel = await screen.findByRole('region', { name: /relative movement/ });
    expect(await within(chartPanel).findByText('Market data is temporarily unavailable.')).toBeInTheDocument();

    fail = false;
    await user.click(within(chartPanel).getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.getByTestId('chart')).toBeInTheDocument());
    expect(screen.queryByText('Market data is temporarily unavailable.')).not.toBeInTheDocument();
    expect(await screen.findByRole('table', { name: /ranked by percent change/ })).toBeInTheDocument();
  });

  it('still charts the companies that loaded when one fails', async () => {
    const working = new MockMarketDataProvider(0);
    const partial: MarketDataProvider = {
      getQuote: (symbol, signal) => working.getQuote(symbol, signal),
      searchSymbols: (query, signal) => working.searchSymbols(query, signal),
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
      searchSymbols: live.searchSymbols.bind(live),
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
      searchSymbols: (query, signal) => working.searchSymbols(query, signal),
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

  it('charts a company picked from the autocomplete suggestions in the current window', async () => {
    const user = userEvent.setup();
    const { provider, getHistory } = spyProvider();
    renderPage(provider);

    await user.type(screen.getByRole('combobox', { name: 'Ticker symbol' }), 'nvidia');
    await user.click(await screen.findByRole('option', { name: /NVIDIA Corporation/ }));

    const panel = await screen.findByRole('region', { name: 'NVDA price' });
    expect(await within(panel).findByTestId('chart')).toHaveAttribute('data-symbols', 'NVDA');
    expect(getHistory).toHaveBeenCalledWith('NVDA', '1D', expect.anything());
    // Existing dashboards are unchanged.
    expect(screen.getByRole('region', { name: /Current day — relative movement/ })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: /ranked by percent change/ })).toBeInTheDocument();
  });

  it('keeps the dashboard working when suggestions fail', async () => {
    const user = userEvent.setup();
    const { provider } = spyProvider({
      searchSymbols: () => Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down')),
    });
    renderPage(provider);

    await user.type(screen.getByRole('combobox', { name: 'Ticker symbol' }), 'aapl');
    expect(await screen.findByText(/Suggestions are unavailable/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show chart' }));

    expect(await screen.findByRole('region', { name: 'AAPL price' })).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: 'IBM summary' })).toBeInTheDocument();
  });
});

describe('DashboardPage: performance ranking', () => {
  type Changes = Record<string, Partial<Record<'1D' | '7D' | '1Q', number>>>;

  /** Provider whose history for each symbol/window starts at 100 and ends at 100 + change. */
  function rankingProvider(changes: Changes, failing: readonly string[] = []): MarketDataProvider {
    const working = new MockMarketDataProvider(0);
    return {
      getQuote: (symbol, signal) => working.getQuote(symbol, signal),
      searchSymbols: (query, signal) => working.searchSymbols(query, signal),
      getHistory: (symbol, window) => {
        if (failing.includes(symbol)) {
          return Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down'));
        }
        const change = changes[symbol]?.[window] ?? 0;
        return Promise.resolve({
          symbol,
          window,
          points: [
            { timestamp: 1_000, close: 100 },
            { timestamp: 2_000, close: 100 + change },
          ],
        });
      },
    };
  }

  const CHANGES: Changes = {
    IBM: { '1D': 1, '7D': -4 },
    MSFT: { '1D': 5, '7D': 2 },
    ORCL: { '1D': -2, '7D': 3 },
    SAP: { '1D': 3, '7D': -1 },
    CRM: { '1D': 0, '7D': 1 },
  };

  async function rankingRows() {
    const table = await screen.findByRole('table', { name: /ranked by percent change/ });
    return within(table).getAllByRole('row').slice(1);
  }

  it('orders companies from best to worst percent change', async () => {
    renderPage(rankingProvider(CHANGES));

    const rows = await rankingRows();

    expect(rows.map((r) => within(r).getAllByRole('cell')[0]?.textContent)).toEqual(['1', '2', '3', '4', '5']);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      expect.stringContaining('MSFT'),
      expect.stringContaining('SAP'),
      expect.stringContaining('IBM'),
      expect.stringContaining('CRM'),
      expect.stringContaining('ORCL'),
    ]);
  });

  it('shows signed changes with text, not only colour', async () => {
    renderPage(rankingProvider(CHANGES));

    const rows = await rankingRows();

    expect(rows[0]).toHaveTextContent('+5.00%');
    expect(rows[3]).toHaveTextContent('0.00%');
    expect(rows[3]).not.toHaveTextContent('+0.00%');
    expect(rows[4]).toHaveTextContent('-2.00%');
    expect(rows[0]).toHaveTextContent('▲');
    expect(rows[4]).toHaveTextContent('▼');
  });

  it('highlights IBM in the ranking', async () => {
    renderPage(rankingProvider(CHANGES));

    const rows = await rankingRows();

    expect(rows[2]).toHaveClass('ranking-row--primary');
    expect(rows[2]).toHaveTextContent('(highlighted)');
    expect(rows.filter((r) => r.classList.contains('ranking-row--primary'))).toHaveLength(1);
  });

  it('re-ranks when the time window changes', async () => {
    const user = userEvent.setup();
    renderPage(rankingProvider(CHANGES));
    await rankingRows();

    await user.click(screen.getByRole('tab', { name: 'Last 7 days' }));

    await waitFor(async () => {
      const rows = await rankingRows();
      expect(within(rows[0]!).getByRole('rowheader')).toHaveTextContent('ORCL');
      expect(within(rows[4]!).getByRole('rowheader')).toHaveTextContent('IBM');
    });
    expect(screen.getByRole('region', { name: 'Performance ranking' })).toHaveTextContent('Last 7 days, best to worst');
  });

  it('shows a loading state while data is retrieved', () => {
    const never: MarketDataProvider = {
      getQuote: () => new Promise(() => undefined),
      getHistory: () => new Promise(() => undefined),
      searchSymbols: () => new Promise(() => undefined),
    };
    renderPage(never);

    const panel = screen.getByRole('region', { name: 'Performance ranking' });
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading');
  });

  it('shows an error with Retry when every company fails, then recovers', async () => {
    const user = userEvent.setup();
    const working = rankingProvider(CHANGES);
    let fail = true;
    renderPage({
      getQuote: working.getQuote.bind(working),
      searchSymbols: working.searchSymbols.bind(working),
      getHistory: (symbol, window, signal) =>
        fail ? Promise.reject(new FinanceError('UPSTREAM_UNAVAILABLE', 'down')) : working.getHistory(symbol, window, signal),
    });

    const panel = await screen.findByRole('region', { name: 'Performance ranking' });
    expect(await within(panel).findByText('Market data is temporarily unavailable.')).toBeInTheDocument();

    fail = false;
    await user.click(within(panel).getByRole('button', { name: 'Retry' }));

    expect(await within(panel).findByRole('table')).toBeInTheDocument();
  });

  it('ranks the companies that loaded and marks the failed one as unavailable', async () => {
    renderPage(rankingProvider(CHANGES, ['MSFT']));

    const rows = await rankingRows();

    expect(rows).toHaveLength(5);
    expect(within(rows[0]!).getByRole('rowheader')).toHaveTextContent('SAP');
    const last = rows[4]!;
    expect(within(last).getByRole('rowheader')).toHaveTextContent('MSFT');
    expect(last).toHaveTextContent('Unavailable');
    expect(within(last).getAllByRole('cell')[0]).toHaveTextContent('—');
  });
});
