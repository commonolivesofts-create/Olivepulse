import { useCallback, useEffect, useState } from 'react';

/**
 * Loads data from the API when the component appears, with loading and error states.
 * @template T
 * @param {(signal: AbortSignal) => Promise<{ data: T }>} load  must be stable (define it outside the component or memoize it)
 * @returns {{ data: T | null, error: Error | null, loading: boolean, reload: () => void, setData: (data: T) => void }}
 */
export function useApiData(load) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      ({ data }) => setState({ data, error: null, loading: false }),
      (error) => {
        if (error.name !== 'AbortError') setState({ data: null, error, loading: false });
      },
    );
    return () => controller.abort();
  }, [load, version]);

  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true }));
    setVersion((v) => v + 1);
  }, []);
  const setData = useCallback((data) => setState({ data, error: null, loading: false }), []);

  return { ...state, reload, setData };
}
