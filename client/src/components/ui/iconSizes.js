/**
 * Icon scale (lucide-react). Every icon uses strokeWidth 1.75 (set once by LucideProvider in App.jsx).
 * Pass `size={ICON.nav}` etc. only when an icon is not the default 16px.
 */
export const ICON_DEFAULTS = { size: 16, strokeWidth: 1.75 };

export const ICON = {
  inline: 14, // next to small text links, e.g. "← Employees", "Change"
  control: 16, // inside buttons, inputs, badges (default)
  nav: 18, // top-bar icon buttons, panel title tiles, list row tiles
  feature: 20, // empty states, top-bar menu button, page-level status icons
  hero: 28, // full-page messages (no access, server unreachable)
};
