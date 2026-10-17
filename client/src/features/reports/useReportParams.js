import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchReportOptions } from './reportsApi.js';

/**
 * Report filters live in the URL (shareable, and drill-down links carry them). Changing a filter goes back
 * to page 1; `sort`/`order` come from the column headers.
 */
export function useReportParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const params = Object.fromEntries(new URLSearchParams(queryKey));
  const update = useCallback(
    (changes) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '' || value == null) next.delete(key);
          else next.set(key, String(value));
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      }),
    [setSearchParams],
  );
  const onSort = useCallback((sort, order) => update({ sort, order }), [update]);
  return { params, queryKey, update, onSort };
}

const loadOptions = (signal) => fetchReportOptions(signal);

/** The people, managers and projects the report filters may offer (the caller's scope). */
export function useReportOptions() {
  const { data } = useApiData(loadOptions);
  return data;
}
