import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AttentionStrip } from './AttentionStrip.jsx';

const renderStrip = (props) =>
  render(
    <MemoryRouter>
      <AttentionStrip {...props} />
    </MemoryRouter>,
  );

describe('AttentionStrip', () => {
  it('shows the most urgent first and leaves out zero counts', () => {
    renderStrip({
      items: [
        { key: 'review', count: 4, label: 'Waiting for review', tone: 'info', to: '/r' },
        { key: 'blocked', count: 0, label: 'Blocked', tone: 'warning', to: '/b' },
        { key: 'overdue', count: 2, label: 'Overdue', tone: 'danger', to: '/o' },
      ],
    });
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['2Overdue', '4Waiting for review']);
    expect(links[0]).toHaveAttribute('href', '/o');
    expect(screen.queryByText('Blocked')).not.toBeInTheDocument();
  });

  it('says all clear when nothing waits', () => {
    renderStrip({ items: [{ key: 'x', count: 0, label: 'Overdue', tone: 'danger', to: '/o' }] });
    expect(screen.getByText(/All clear/)).toBeInTheDocument();
  });

  it('shows placeholders while loading instead of all clear', () => {
    renderStrip({ items: [], loading: true });
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
    expect(screen.queryByText(/All clear/)).not.toBeInTheDocument();
  });
});
