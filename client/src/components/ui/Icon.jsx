/**
 * Stage 20 icon: one Material Symbols Rounded glyph (self-hosted font, see main.jsx).
 * `name` is the symbol name from https://fonts.google.com/icons, e.g. "fingerprint", "view_kanban".
 * Decorative by default (hidden from screen readers); pass `label` when the icon alone carries meaning.
 * `fill` uses the filled style (for an active item).
 * The glyph is drawn by CSS from `data-icon` (.op-symbol::before in index.css), so the symbol's name is never part
 * of the page text (copying text, or tests reading it, never pick up "close" or "check").
 */
export function Icon({ name, size = 20, fill = false, label, className = '' }) {
  return (
    <span
      data-icon={name}
      className={`material-symbols-rounded op-symbol shrink-0 select-none ${className}`}
      style={{ fontSize: size, fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' 400, 'opsz' ${size}` }}
      aria-hidden={label ? undefined : 'true'}
      role={label ? 'img' : undefined}
      aria-label={label}
    />
  );
}
