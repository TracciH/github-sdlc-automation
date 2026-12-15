import { useEffect, useState } from 'react';
import { normalizeSearchQuery } from '../domain/metrics';
import type { SymbolSuggestion } from '../domain/types';
import { useMarketData } from '../services/ProviderContext';

export const SEARCH_DEBOUNCE_MS = 250;

export interface SymbolSearchState {
  /** idle: query too short/invalid; loading: waiting for a result; done / error: finished. */
  status: 'idle' | 'loading' | 'done' | 'error';
  suggestions: readonly SymbolSuggestion[];
}

interface Settled {
  /** The normalized query this result belongs to. */
  query: string;
  suggestions: readonly SymbolSuggestion[];
  failed: boolean;
}

const NONE: readonly SymbolSuggestion[] = [];

/**
 * Debounced company search. Nothing is requested while `text` is not a usable query
 * (too short or invalid characters). A response only counts when it belongs to the
 * query currently typed, so a slow older request can never replace a newer result.
 */
export function useSymbolSearch(text: string, debounceMs = SEARCH_DEBOUNCE_MS): SymbolSearchState {
  const provider = useMarketData();
  const [settled, setSettled] = useState<Settled | undefined>(undefined);
  const query = normalizeSearchQuery(text);

  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      provider
        .searchSymbols(query, controller.signal)
        .then((suggestions) => {
          if (!controller.signal.aborted) setSettled({ query, suggestions, failed: false });
        })
        .catch(() => {
          if (!controller.signal.aborted) setSettled({ query, suggestions: NONE, failed: true });
        });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [provider, query, debounceMs]);

  if (query === null) return { status: 'idle', suggestions: NONE };
  if (settled?.query !== query) return { status: 'loading', suggestions: NONE };
  return settled.failed
    ? { status: 'error', suggestions: NONE }
    : { status: 'done', suggestions: settled.suggestions };
}
