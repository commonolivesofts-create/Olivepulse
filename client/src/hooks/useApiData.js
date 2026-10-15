import { useCallback, useEffect, useState } from 'react';

/**
 * Loads data from the API when the component appears, with loading and error states.
 * Keeps the previous data while reloading, so lists do not flash empty.
 * @template T
 * @param {(signal: AbortSignal) => Promise<{ data: T, meta?: object }>} load  must be stable (define it outside the component or memoize it)
 * @returns {{ data: T | null, meta: object | null, error: Error | null, loading: boolean, reload: () => void, setData: (data: T) => void }}
 */
export function useApiData(load) {
  const [state, setState] = useState({ data: null, meta: null, error: null, loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      ({ data, meta }) => setState({ data, meta: meta ?? null, error: null, loading: false }),
      (error) => {
        if (error.name !== 'AbortError') setState((prev) => ({ ...prev, error, loading: false }));
      },
    );
    return () => controller.abort();
  }, [load, version]);

  // Mark as loading whenever the request changes (new filters, reload).
  // Functions are wrapped in () => … because useState would otherwise call them instead of storing them.
  const [lastLoad, setLastLoad] = useState(() => load);
  if (lastLoad !== load) {
    setLastLoad(() => load);
    setState((prev) => ({ ...prev, loading: true }));
  }

  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true }));
    setVersion((v) => v + 1);
  }, []);
  const setData = useCallback((data) => setState((prev) => ({ ...prev, data, error: null, loading: false })), []);

  return { ...state, reload, setData };
}
