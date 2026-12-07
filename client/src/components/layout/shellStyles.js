/**
 * Shared classes of the top bar (Stage 5G part 2).
 * iconButton: a 40px bordered icon button (44px on phones) — sun/moon, bell, menu button (Stage 20).
 * pill: a rounded link or button in the bar; navy when it holds the current page.
 */
export const iconButton = (active = false) =>
  // Stage 20: a 40px square with 12px corners, a hairline border and the panel colour (mockup header buttons).
  'relative flex size-[40px] shrink-0 items-center justify-center rounded-[12px] border bg-surface transition-colors ' +
  'max-sm:size-touch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  (active ? 'border-primary text-primary' : 'border-line text-ink hover:border-line-strong');

export const pill = (active = false, open = false) => {
  let state = 'text-ink-muted hover:bg-surface-alt hover:text-ink';
  if (active) state = 'bg-primary-soft text-primary';
  else if (open) state = 'bg-surface-alt text-ink';
  return (
    'flex h-item items-center gap-1.5 rounded-full px-3.5 font-medium whitespace-nowrap transition-colors ' +
    `focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${state}`
  );
};
