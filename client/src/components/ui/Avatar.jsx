/** First letters of the first two words: "Ada Lovelace" → "AL". */
function initialsOf(name) {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

const SIZES = { sm: 'size-7 text-overline', md: 'size-8 text-caption' };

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
