import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { TrendBars } from './TrendBars.jsx';

describe('TrendBars (D-86)', () => {
  it('writes every value, links bars to their report, and shows empty weeks without a link', () => {
    render(
      <MemoryRouter>
        <TrendBars
          label="Compliance per week"
          max={100}
          labelPrefix="week of"
          items={[
            { key: 'a', label: '5 Oct', value: 80, display: '80%', to: '/reports/a' },
            { key: 'b', label: '12 Oct', value: null },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('list', { name: 'Compliance per week' })).toBeInTheDocument();
    // The name is the visible text (80%, 5 Oct) plus the hidden prefix (WCAG 2.5.3 label in name).
    expect(screen.getByRole('link', { name: /^80%.*week of 5 Oct$/ })).toHaveAttribute('href', '/reports/a');
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
