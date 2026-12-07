import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ListChecks, ShieldOff } from './symbols.jsx';
import { NotFoundPage } from '../../features/system/NotFoundPage.jsx';
import { EmptyState } from './EmptyState.jsx';
import { StatusMessage } from './StatusMessage.jsx';

describe('empty, error and not-found states (Stage 5G)', () => {
  it('EmptyState says what is empty; the illustration is hidden from screen readers', () => {
    const { container } = render(
      <EmptyState icon={ListChecks} title="No tasks found">
        Try a different search or filter.
      </EmptyState>,
    );
    expect(screen.getByText('No tasks found')).toBeInTheDocument();
    expect(screen.getByText('Try a different search or filter.')).toBeInTheDocument();
    expect(container.querySelector('svg').closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('StatusMessage is a heading with its explanation, and the main landmark when it is the whole page', () => {
    const { unmount } = render(
      <StatusMessage icon={ShieldOff} title="You don't have access to this page">
        Ask an administrator.
      </StatusMessage>,
    );
    expect(screen.getByRole('heading', { level: 1, name: "You don't have access to this page" })).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to home page' })).toHaveAttribute('href', '/');
  });
});
