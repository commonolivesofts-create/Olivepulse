import { Link } from 'react-router';
import { Avatar } from './Avatar.jsx';

/**
 * Stage 21H — a person in a list (mockup lists): avatar, the name (a link when `to` is given) and a small mono second
 * line (code, e-mail, role …). Inactive people get a muted avatar.
 * @param {{ name: string, to?: string, sub?: import('react').ReactNode, muted?: boolean }} props
 */
export function PersonCell({ name, to, sub, muted = false }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar name={name ?? '—'} muted={muted} />
      <span className="min-w-0">
        {to ? (
          <Link to={to} className="block truncate font-medium text-ink hover:text-primary hover:underline">
            {name}
          </Link>
        ) : (
          <span className="block truncate font-medium text-ink">{name ?? '—'}</span>
        )}
        {sub && <span className="block truncate font-mono text-[11px] text-ink-faint">{sub}</span>}
      </span>
    </span>
  );
}
