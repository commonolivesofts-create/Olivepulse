/**
 * Shared classes of the top bar (Stage 5G part 2).
 * iconButton: a 32px icon button with 6px corners (44px on phones) — theme switch, bell, menu button (Stage 18B).
 * pill: a rounded link or button in the bar; navy when it holds the current page.
 */
export const iconButton = (active = false) =>
  'relative flex size-control shrink-0 items-center justify-center rounded-sm transition-colors max-sm:size-touch ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  (active ? 'bg-primary-soft text-primary' : 'text-ink-muted hover:bg-surface-alt hover:text-ink');

export const pill = (active = false, open = false) => {
  let state = 'text-ink-muted hover:bg-surface-alt hover:text-ink';
  if (active) state = 'bg-primary-soft text-primary';
  else if (open) state = 'bg-surface-alt text-ink';
  return (
    'flex h-item items-center gap-1.5 rounded-full px-3.5 font-medium whitespace-nowrap transition-colors ' +
    `focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${state}`
  );
};
