/**
 * Page title (Stage 20, mockup v2): no card - the area as a small mono uppercase eyebrow, the heading in Bricolage
 * Grotesque (24-32px), an optional scope pill beside it (a dot in the accent), the description below and the page's
 * actions on the right, aligned to the bottom. Every page uses it.
 * @param {{ title: string, eyebrow?: string, description?: string, scope?: string,
 *           actions?: import('react').ReactNode }} props
 */
export function PageHeader({ title, eyebrow, description, scope, actions }) {
  return (
    <div className="op-page-head mb-[18px] flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-auto">
        {eyebrow && (
          <p className="font-mono text-[11px] leading-none font-medium tracking-[0.1em] text-ink-faint uppercase">
            {eyebrow}
          </p>
        )}
        <div className={`flex flex-wrap items-center gap-3 ${eyebrow ? 'mt-2.5' : ''}`}>
          <h1 className="font-heading text-[clamp(24px,3vw,32px)] leading-[1.15] font-bold tracking-[-0.035em] text-ink">
            {title}
          </h1>
          {scope && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-2.5 py-1.5 text-[12px] leading-none font-medium text-ink-muted">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-fill" />
              {scope}
            </span>
          )}
        </div>
        {description && <p className="mt-2 max-w-3xl text-small text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
