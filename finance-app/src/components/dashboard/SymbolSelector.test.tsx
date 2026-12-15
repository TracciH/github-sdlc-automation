import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FinanceError } from '../../domain/errors';
import type { SymbolSuggestion } from '../../domain/types';
import type { MarketDataProvider } from '../../services/MarketDataProvider';
import { MockMarketDataProvider } from '../../services/MockMarketDataProvider';
import { MarketDataProviderContext } from '../../services/ProviderContext';
import { SymbolSelector } from './SymbolSelector';

function setup(selected: string | null = null) {
  const onSelect = vi.fn();
  const onClear = vi.fn();
  const user = userEvent.setup();
  render(<SymbolSelector selected={selected} onSelect={onSelect} onClear={onClear} />);
  return { onSelect, onClear, user };
}

describe('SymbolSelector', () => {
  it('submits a normalized symbol', async () => {
    const { onSelect, user } = setup();
    await user.type(screen.getByLabelText('Ticker symbol'), '  aapl ');
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(onSelect).toHaveBeenCalledWith('AAPL');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('submits with the Enter key', async () => {
    const { onSelect, user } = setup();
    await user.type(screen.getByLabelText('Ticker symbol'), 'msft{Enter}');
    expect(onSelect).toHaveBeenCalledWith('MSFT');
  });

  it('asks for input when the field is empty', async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a ticker symbol');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each(['<script>', 'AB CD', "IBM'; DROP"])('rejects %j with a clear message', async (value) => {
    const { onSelect, user } = setup();
    const input = screen.getByLabelText('Ticker symbol');
    await user.type(input, value);
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(screen.getByRole('alert')).toHaveTextContent('not a valid ticker symbol');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clears the error after a valid submit', async () => {
    const { onSelect, user } = setup();
    const input = screen.getByLabelText('Ticker symbol');
    await user.type(input, '<x>{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'ibm{Enter}');
    expect(onSelect).toHaveBeenCalledWith('IBM');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides Clear until a symbol is selected', () => {
    setup(null);
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('calls onClear and empties the field', async () => {
    const { onClear, user } = setup('AAPL');
    const input = screen.getByLabelText('Ticker symbol');
    await user.type(input, 'aapl');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(input).toHaveValue('');
  });
});

describe('SymbolSelector suggestions', () => {
  const apple: SymbolSuggestion = { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' };
  const applied: SymbolSuggestion = { symbol: 'AMAT', name: 'Applied Materials, Inc.', exchange: 'NASDAQ' };

  function setupWithSearch(searchSymbols: MarketDataProvider['searchSymbols']) {
    const base = new MockMarketDataProvider(0);
    const provider: MarketDataProvider = {
      getQuote: base.getQuote.bind(base),
      getHistory: base.getHistory.bind(base),
      searchSymbols,
    };
    const onSelect = vi.fn();
    const onClear = vi.fn();
    const user = userEvent.setup();
    render(
      <MarketDataProviderContext provider={provider}>
        <SymbolSelector selected={null} onSelect={onSelect} onClear={onClear} />
      </MarketDataProviderContext>,
    );
    return { onSelect, user, input: screen.getByRole('combobox', { name: 'Ticker symbol' }) };
  }

  const twoResults = () => vi.fn<MarketDataProvider['searchSymbols']>(async () => [apple, applied]);

  it('shows matches with symbol, name and exchange as the user types', async () => {
    const { user, input } = setupWithSearch(twoResults());

    await user.type(input, 'appl');

    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('AAPL');
    expect(options[0]).toHaveTextContent('Apple Inc.');
    expect(options[0]).toHaveTextContent('NASDAQ');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(input).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
  });

  it('does not search until at least 2 characters are typed', async () => {
    const search = twoResults();
    const { user, input } = setupWithSearch(search);

    await user.type(input, 'a');
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('charts the suggestion chosen with the mouse and closes the list', async () => {
    const { user, onSelect, input } = setupWithSearch(twoResults());
    await user.type(input, 'appl');

    await user.click(await screen.findByRole('option', { name: /Applied Materials/ }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith('AMAT');
    expect(input).toHaveValue('AMAT');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('supports the keyboard: arrows move, Enter selects', async () => {
    const { user, onSelect, input } = setupWithSearch(twoResults());
    await user.type(input, 'appl');
    const options = await screen.findAllByRole('option');

    await user.keyboard('{ArrowDown}');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options[0]?.id);

    await user.keyboard('{ArrowDown}');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveAttribute('aria-selected', 'false');

    await user.keyboard('{ArrowDown}'); // wraps to the first option
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowUp}'); // wraps back to the last option
    expect(options[1]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('AMAT');
  });

  it('closes the list on Escape without selecting anything', async () => {
    const { user, onSelect, input } = setupWithSearch(twoResults());
    await user.type(input, 'appl');
    await screen.findByRole('listbox');

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('appl');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('still submits the typed text on Enter when no suggestion is highlighted', async () => {
    const { user, onSelect, input } = setupWithSearch(twoResults());
    await user.type(input, 'appl');
    await screen.findByRole('listbox');

    await user.keyboard('{Enter}');

    expect(onSelect).toHaveBeenCalledExactlyOnceWith('APPL');
  });

  it('announces the number of suggestions to screen readers', async () => {
    const { user, input } = setupWithSearch(twoResults());
    await user.type(input, 'appl');

    expect(await screen.findByRole('status')).toHaveTextContent('2 suggestions available.');
  });

  it('tells the user when nothing matches, and typing a ticker still works', async () => {
    const { user, onSelect, input } = setupWithSearch(vi.fn(async () => []));
    await user.type(input, 'zzzz');

    expect(await screen.findByRole('status')).toHaveTextContent('No matching companies');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('ZZZZ');
  });

  it('degrades to a plain ticker field when suggestions fail', async () => {
    const { user, onSelect, input } = setupWithSearch(
      vi.fn(async () => {
        throw new FinanceError('UPSTREAM_UNAVAILABLE', 'down');
      }),
    );
    await user.type(input, 'aapl');

    expect(await screen.findByRole('status')).toHaveTextContent('Suggestions are unavailable');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('AAPL');
  });

  it('closes the list when the field loses focus', async () => {
    const { user, input } = setupWithSearch(twoResults());
    await user.type(input, 'appl');
    await screen.findByRole('listbox');

    await user.tab();

    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });
});
