import { describe, expect, it, vi } from 'vitest';
import { useCallback, useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import { useApiData } from './useApiData.js';

function Viewer({ load }) {
  const { data, meta, loading, error } = useApiData(load);
  if (error) return <p>error: {error.message}</p>;
  if (loading && !data) return <p>loading</p>;
  return (
    <p>
      {data.join(',')} · total {meta?.total} {loading ? '(reloading)' : ''}
    </p>
  );
}

describe('useApiData', () => {
  it('loads once, keeps data and meta, and does not loop', async () => {
    const load = vi.fn(async () => ({ data: ['a', 'b'], meta: { total: 2 } }));
    render(<Viewer load={load} />);
    expect(await screen.findByText('a,b · total 2')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads when the load function changes (e.g. new filters)', async () => {
    function WithFilter() {
      const [q, setQ] = useState('x');
      const load = useCallback(async () => ({ data: [q], meta: { total: 1 } }), [q]);
      return (
        <>
          <button type="button" onClick={() => setQ('y')}>
            change
          </button>
          <Viewer load={load} />
        </>
      );
    }
    render(<WithFilter />);
    expect(await screen.findByText('x · total 1')).toBeInTheDocument();
    await act(async () => screen.getByRole('button').click());
    expect(await screen.findByText('y · total 1')).toBeInTheDocument();
  });

  it('shows errors', async () => {
    const load = vi.fn(async () => {
      throw new Error('boom');
    });
    render(<Viewer load={load} />);
    expect(await screen.findByText('error: boom')).toBeInTheDocument();
  });
});
