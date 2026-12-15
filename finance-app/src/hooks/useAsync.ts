import { useEffect, useMemo, useState } from 'react';

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
}

interface Settled<T> {
  token: object;
  data: T | undefined;
  error: unknown;
}

/**
 * Runs an abortable async loader whenever `loader` changes (or `retry` is called).
 * Callers must memoize `loader` with `useCallback` so its identity only changes with its inputs.
 */
export function useAsync<T>(
  loader: (signal: AbortSignal) => Promise<T>,
): AsyncState<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | undefined>(undefined);

  // A fresh token identifies each request; results from older tokens are treated as "loading".
  // `attempt` is intentionally a dependency so retry() issues a new request.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const token = useMemo(() => ({}), [loader, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSettled({ token, data, error: undefined });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setSettled({ token, data: undefined, error });
      });
    return () => controller.abort();
  }, [loader, token]);

  const current = settled?.token === token ? settled : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: current === undefined,
    retry: () => setAttempt((n) => n + 1),
  };
}
