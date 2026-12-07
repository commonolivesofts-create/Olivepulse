import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pencil } from './symbols.jsx';
import { Button } from './Button.jsx';

describe('Button', () => {
  it('runs onClick and is a real button (keyboard focusable)', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    await userEvent.tab();
    expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is disabled and announced as busy while loading', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: /Save/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveTextContent('Loading');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('gives icon-only buttons an accessible name and tooltip', () => {
    render(<Button icon={Pencil} iconOnly label="Edit employee" />);
    const button = screen.getByRole('button', { name: 'Edit employee' });
    expect(button).toHaveAttribute('title', 'Edit employee');
  });

  it('uses 44px touch targets on phones', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button').className).toContain('max-sm:h-touch');
  });
});
