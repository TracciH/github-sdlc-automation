import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceError } from '../domain/errors';
import type { SymbolSuggestion } from '../domain/types';
import type { MarketDataProvider } from '../services/MarketDataProvider';
import { MockMarketDataProvider } from '../services/MockMarketDataProvider';
import { MarketDataProviderContext } from '../services/ProviderContext';
import { useSymbolSearch } from './useSymbolSearch';

const DEBOUNCE = 250;
const apple: SymbolSuggestion = { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' };
const amazon: SymbolSuggestion = { symbol: 'AMZN', name: 'Amazon.com, Inc.', exchange: 'NASDAQ' };

function providerWith(searchSymbols: MarketDataProvider['searchSymbols']): MarketDataProvider {
  const base = new MockMarketDataProvider(0);
  return { getQuote: base.getQuote.bind(base), getHistory: base.getHistory.bind(base), searchSymbols };
}

function setup(provider: MarketDataProvider, initial: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MarketDataProviderContext provider={provider}>{children}</MarketDataProviderContext>
  );
  return renderHook(({ text }) => useSymbolSearch(text), { wrapper, initialProps: { text: initial } });
}

describe('useSymbolSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not search while the text is too short or invalid', () => {
    const search = vi.fn<MarketDataProvider['searchSymbols']>(async () => []);
    const { result, rerender } = setup(providerWith(search), 'a');

    act(() => vi.advanceTimersByTime(DEBOUNCE * 2));
    expect(result.current.status).toBe('idle');

    rerender({ text: '<script>' });
    act(() => vi.advanceTimersByTime(DEBOUNCE * 2));
    expect(result.current.status).toBe('idle');
    expect(search).not.toHaveBeenCalled();
  });

  it('waits for the debounce, then searches once with the normalized query', async () => {
    const search = vi.fn<MarketDataProvider['searchSymbols']>(async () => [apple]);
    const { result } = setup(providerWith(search), '  app  ');

    expect(result.current.status).toBe('loading');
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE - 1));
    expect(search).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]?.[0]).toBe('app');
    expect(result.current).toEqual({ status: 'done', suggestions: [apple] });
  });

  it('collapses fast typing into a single request for the final text', async () => {
    const search = vi.fn<MarketDataProvider['searchSymbols']>(async () => [apple]);
    const { rerender } = setup(providerWith(search), 'ap');

    await act(() => vi.advanceTimersByTimeAsync(100));
    rerender({ text: 'app' });
    await act(() => vi.advanceTimersByTimeAsync(100));
    rerender({ text: 'appl' });
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE));

    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]?.[0]).toBe('appl');
  });

  it('never lets a slow older response replace the newer result', async () => {
    const pending = new Map<string, (value: SymbolSuggestion[]) => void>();
    const search = vi.fn<MarketDataProvider['searchSymbols']>(
      (query) => new Promise<SymbolSuggestion[]>((resolve) => pending.set(query, resolve)),
    );
    const { result, rerender } = setup(providerWith(search), 'ap');

    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE));
    rerender({ text: 'am' });
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE));
    expect(search).toHaveBeenCalledTimes(2);

    // The newer query answers first, then the older one arrives late.
    await act(async () => pending.get('am')?.([amazon]));
    await act(async () => pending.get('ap')?.([apple]));

    expect(result.current).toEqual({ status: 'done', suggestions: [amazon] });
  });

  it('aborts the previous request when the text changes', async () => {
    const signals: AbortSignal[] = [];
    const search = vi.fn<MarketDataProvider['searchSymbols']>((_query, signal) => {
      if (signal) signals.push(signal);
      return new Promise<SymbolSuggestion[]>(() => undefined);
    });
    const { rerender } = setup(providerWith(search), 'ap');

    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE));
    rerender({ text: 'am' });

    expect(signals[0]?.aborted).toBe(true);
  });

  it('reports an error state when the search fails', async () => {
    const search = vi.fn<MarketDataProvider['searchSymbols']>(async () => {
      throw new FinanceError('UPSTREAM_UNAVAILABLE', 'down');
    });
    const { result } = setup(providerWith(search), 'apple');

    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE));

    expect(result.current).toEqual({ status: 'error', suggestions: [] });
  });

  it('returns to idle with no suggestions when the text is cleared', async () => {
    const search = vi.fn<MarketDataProvider['searchSymbols']>(async () => [apple]);
    const { result, rerender } = setup(providerWith(search), 'apple');
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE));
    expect(result.current.status).toBe('done');

    rerender({ text: '' });

    expect(result.current).toEqual({ status: 'idle', suggestions: [] });
  });
});
