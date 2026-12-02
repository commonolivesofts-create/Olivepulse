/**
 * Page title (Stage 19): a compact pastel banner card like the dashboard's: the theme's soft gradient, the area as a
 * small pill (eyebrow), the heading, an optional description and the page's actions on the right. Every page uses it,
 * so all pages share the dashboard's look. Menus inside the actions float above it (they are never clipped).
 * @param {{ title: string, eyebrow?: string, description?: string, actions?: import('react').ReactNode }} props
 */
export function PageHeader({ title, eyebrow, description, actions }) {
  return (
    <div className="op-page-head hero-surface mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-3xl px-4 py-4 sm:px-5">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-glass-line bg-surface/70 px-2.5 py-0.5 text-overline font-semibold tracking-wide text-primary uppercase">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
            {eyebrow}
          </p>
        )}
        <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-ink sm:text-[24px]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-small text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
