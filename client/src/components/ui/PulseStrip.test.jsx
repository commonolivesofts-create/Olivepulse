import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PulseStrip } from './PulseStrip.jsx';

describe('PulseStrip', () => {
  it('describes the day in words for screen readers', () => {
    render(<PulseStrip shiftStart={540} shiftEnd={1080} inAt={587} now={930} late />);
    expect(screen.getByRole('img')).toHaveAccessibleName('Shift 09:00 to 18:00, in at 09:47 (late), still in');
  });

  it('says when nobody is in and when a punch is missing', () => {
    const { rerender } = render(<PulseStrip shiftStart={480} shiftEnd={1020} />);
    expect(screen.getByRole('img')).toHaveAccessibleName('Shift 08:00 to 17:00, not in');
    rerender(<PulseStrip shiftStart={480} shiftEnd={1020} inAt={478} outAt={1030} missingPunch />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Shift 08:00 to 17:00, in at 07:58, out at 17:10, a punch is missing',
    );
  });
});
