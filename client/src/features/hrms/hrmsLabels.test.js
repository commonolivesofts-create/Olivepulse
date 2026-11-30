import { describe, expect, it } from 'vitest';
import { minutesOf } from './hrmsLabels.js';

describe('minutesOf', () => {
  it('reads register times, including after midnight', () => {
    expect(minutesOf('09:05')).toBe(545);
    expect(minutesOf('00:00')).toBe(0);
    expect(minutesOf('01:10 +1')).toBe(1510);
  });

  it('gives null for anything that is not a time', () => {
    expect(minutesOf('—')).toBeNull();
    expect(minutesOf(undefined)).toBeNull();
    expect(minutesOf('9:05')).toBeNull();
  });
});
