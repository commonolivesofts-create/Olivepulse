import { Icon } from './Icon.jsx';

/**
 * Draws an icon given either a Material Symbols name (Stage 20) or an icon component (the named icons in
 * symbols.jsx, which pages import). Returns null without an icon.
 * @param {string | import('react').ElementType | undefined} icon
 * @param {{ size?: number, fill?: boolean, className?: string }} [options]
 */
export function renderIcon(icon, { size = 18, fill = false, className = '' } = {}) {
  if (!icon) return null;
  if (typeof icon === 'string') return <Icon name={icon} size={size} fill={fill} className={className} />;
  const Legacy = icon;
  return <Legacy size={Math.round(size * 0.85)} className={className} aria-hidden="true" />;
}
