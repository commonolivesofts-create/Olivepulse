import { useCallback, useEffect, useState } from 'react';
import { fetchReadiness } from './systemApi.js';

/**
 * Loads /ready and works out the state of the API and the database.
 * api/database: 'checking' | 'up' | 'down'
 */
export function useReadiness() {
  const [state, setState] = useState({ api: 'checking', database: 'checking', detail: null, checkedAt: null });

  const check = useCallback(async () => {
    setState((prev) => ({ ...prev, api: 'checking', database: 'checking' }));
    const checkedAt = new Date();

    try {
      const { data } = await fetchReadiness();
      setState({ api: 'up', database: 'up', detail: data, checkedAt });
    } catch (error) {
      // status 0 = the API itself did not answer; any other status = API answered but the database is down.
      const apiUp = error.status > 0;
      setState({
        api: apiUp ? 'up' : 'down',
        database: apiUp ? 'down' : 'unknown',
        detail: { code: error.code, message: error.message, requestId: error.requestId },
        checkedAt,
      });
    }
  }, []);

  useEffect(() => {
    // Initial load on mount; the request result is set asynchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    check();
  }, [check]);

  return { ...state, recheck: check };
}
