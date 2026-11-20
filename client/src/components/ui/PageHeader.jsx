/**
 * Page title row (premium redesign): an optional eyebrow (the area the page belongs to), the heading (Geist),
 * an optional description and the page's actions on the right. Every page uses it, so all pages share one
 * header rhythm.
 * @param {{ title: string, eyebrow?: string, description?: string, actions?: import('react').ReactNode }} props
 */
export function PageHeader({ title, eyebrow, description, actions }) {
  return (
    <div className="op-page-head mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1.5 font-mono text-overline tracking-wider text-primary uppercase">{eyebrow}</p>}
        <h1 className="text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-ink">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
