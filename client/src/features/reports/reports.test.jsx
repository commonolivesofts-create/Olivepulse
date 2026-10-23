import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { CountLink } from '../../components/ui/Table.jsx';
import { formatDuration, rateLabel, reportLink, reportTitle } from './reportLabels.js';

describe('report drill-down links (D-80)', () => {
  it('keep the period and people filters, and add or remove extras', () => {
    const params = {
      period: 'custom',
      from: '2026-10-01',
      to: '2026-10-17',
      managerId: '4',
      sort: 'missing',
      page: '3',
    };
    expect(
      reportLink('/reports/daily-compliance/days', params, { employeeId: 9, managerId: '', group: 'missing' }),
    ).toBe('/reports/daily-compliance/days?period=custom&from=2026-10-01&to=2026-10-17&employeeId=9&group=missing');
    expect(reportLink('/reports/employees', {})).toBe('/reports/employees');
  });

  it('shows the rate as a percentage, or a dash when there is nothing to count', () => {
    expect(rateLabel(87.5)).toBe('87.5%');
    expect(rateLabel(null)).toBe('—');
  });
});

describe('CountLink', () => {
  it('links non-zero numbers to their records and leaves zero and unknown as text', () => {
    const { rerender } = render(
      <MemoryRouter>
        <CountLink value={3} to="/reports/x" label="3 missing days for Ali" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '3 missing days for Ali' })).toHaveAttribute('href', '/reports/x');
    rerender(
      <MemoryRouter>
        <CountLink value={0} to="/reports/x" label="none" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('0')).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <CountLink value={null} to="/reports/x" label="unknown" />
      </MemoryRouter>,
    );
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});

describe('formatDuration (5B)', () => {
  it('shows minutes, hours or days, and a dash when there is no value', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(310)).toBe('5 h 10 min');
    expect(formatDuration(1440 * 3 + 240)).toBe('3 d 4 h');
  });
});

describe('Email report names (D-137)', () => {
  it('names each report as its tab does', () => {
    expect(reportTitle('/tasks')).toBe('Task performance');
    expect(reportTitle('/daily-compliance/days')).toBe('Daily submission register — days');
    expect(reportTitle('/daily-compliance')).toBe('Daily submission register');
    expect(reportTitle('/employees/12/tasks')).toBe('Employee tasks');
    expect(reportTitle('/employees')).toBe('Employee work summary');
    expect(reportTitle('/activity')).toBe('Activity');
  });
});
