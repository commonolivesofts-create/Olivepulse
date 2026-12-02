import { Illustration } from './Illustration.jsx';

/**
 * Message shown when a list has nothing to show (Stage 5G): the line-and-node illustration with the list's icon in
 * the amber ring, on the grid texture.
 * @param {{ icon?: import('react').ElementType, title: string, children?: import('react').ReactNode, action?: import('react').ReactNode }} props
 */
export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="m-3 flex flex-col items-center gap-2 rounded-2xl bg-[radial-gradient(ellipse_at_top,var(--color-primary-soft),transparent_70%)] px-4 py-8 text-center">
      <Illustration icon={icon} className="mb-1 w-48 sm:w-56" />
      <p className="font-heading text-heading font-semibold text-ink">{title}</p>
      {children && <p className="max-w-sm text-ink-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
