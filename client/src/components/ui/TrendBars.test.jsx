import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { TrendBars } from './TrendBars.jsx';

const ITEMS = [
  { key: 'a', label: '5 Oct', value: 80, display: '80%', to: '/reports/a' },
  { key: 'b', label: '12 Oct', value: null },
  { key: 'c', label: '19 Oct', value: 60, display: '60%', to: '/reports/c' },
];

const draw = (props) =>
  render(
    <MemoryRouter>
      <TrendBars label="Compliance per week" max={100} labelPrefix="week of" items={ITEMS} {...props} />
    </MemoryRouter>,
  );

describe('TrendBars (D-86, Stage 5G)', () => {
  it('writes every value, links weeks to their report, and shows empty weeks without a link', () => {
    draw();
    expect(screen.getByRole('list', { name: 'Compliance per week' })).toBeInTheDocument();
    // The name is the visible text (80%, 5 Oct) plus the hidden prefix (WCAG 2.5.3 label in name).
    expect(screen.getByRole('link', { name: /^80%.*week of 5 Oct$/ })).toHaveAttribute('href', '/reports/a');
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('highlights the last week with a value in amber, or the one asked for', () => {
    const { unmount } = draw();
    expect(screen.getByText('60%').className).toContain('text-primary');
    expect(screen.getByText('80%').className).not.toContain('text-primary');
    unmount();
    draw({ highlightKey: 'a' });
    expect(screen.getByText('80%').className).toContain('text-primary');
  });

  it('keeps the same weeks, values and links as a line', () => {
    draw({ variant: 'line' });
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /^60%.*week of 19 Oct$/ })).toHaveAttribute('href', '/reports/c');
  });
});
