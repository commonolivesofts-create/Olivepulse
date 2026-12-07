import { initialsOf } from '../../utils/initials.js';

const SIZES = {
  sm: 'size-7 text-overline',
  md: 'size-8 text-caption',
  header: 'size-full text-[13px]', // Stage 20: fills the 40px header account button
  lg: 'size-[48px] text-[17px]',
  xl: 'size-20 text-[26px]',
};

/**
 * Round initials for a person (approved exception to the 6–10px radius rule).
 * Decorative: the name is always shown next to it, so screen readers skip it.
 */
export function Avatar({ name, size = 'sm', muted = false }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${SIZES[size]} ${
        muted ? 'bg-surface-alt text-ink-muted' : 'bg-primary-soft text-primary'
      }`}
    >
      {initialsOf(name)}
    </span>
  );
}
