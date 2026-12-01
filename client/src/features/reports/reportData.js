import { useCallback, useState } from 'react';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';

/** Shared filter defaults and data hooks of the attendance and deduction reports (enhancement stages 1–2). */

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const now = new Date();
export const CURRENT_YEAR = now.getFullYear();
export const YEAR_OPTIONS = Array.from({ length: 6 }, (_, i) => ({
  value: String(CURRENT_YEAR - i),
  label: String(CURRENT_YEAR - i),
}));
export const MONTH_OPTIONS = [
  { value: '', label: 'All months' },
  ...MONTHS.map((m, i) => ({ value: String(i + 1), label: m })),
];
export const q = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
export const days = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export const adminDefaults = () => ({
  entityId: '',
  year: String(CURRENT_YEAR),
  month: String(now.getMonth() + 1),
  employeeId: '',
  groupBy: 'employee',
});
export const ownDefaults = () => ({ year: String(CURRENT_YEAR), month: String(now.getMonth() + 1) });

export const usePagedReport = (path, params) => {
  const query = params ? q(params) : '';
  const load = useCallback(
    (signal) => (query ? apiRequest(`${path}?${query}`, { signal }) : Promise.resolve({ data: null })),
    [path, query],
  );
  return { ...useApiData(load), query };
};

export function useAdminReport(path) {
  const [applied, setApplied] = useState(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ sort: 'name', order: 'asc' });
  const params = applied ? { ...applied, page, pageSize: 25, ...sort } : null;
  const report = usePagedReport(path, params);
  const fileQuery = applied ? q({ ...applied, ...sort }) : '';
  return {
    ...report,
    applied,
    page,
    setPage,
    sort,
    onSort: (column, order) => {
      setSort({ sort: column, order });
      setPage(1);
    },
    generate: (filters) => {
      setApplied(filters);
      setPage(1);
    },
    reset: () => setApplied(null),
    fileQuery,
  };
}

export function useOwnReport(path, initial) {
  const [applied, setApplied] = useState(() => initial ?? ownDefaults());
  const report = usePagedReport(path, applied);
  return { ...report, applied, generate: setApplied, reset: () => setApplied(ownDefaults()) };
}
