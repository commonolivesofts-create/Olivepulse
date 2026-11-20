/**
 * A shimmering placeholder in the shape of the content that is loading, so the page keeps its layout instead of
 * jumping when data arrives. Decorative; the region using it says "Loading…" to screen readers.
 * @param {{ className?: string }} props  size and shape, e.g. "h-6 w-24 rounded-full"
 */
export function Skeleton({ className = 'h-4 w-full' }) {
  return <span aria-hidden="true" className={`op-skeleton block rounded-lg ${className}`} />;
}

/** A card-sized loading block: a title line and a few content lines, at the height the card will have. */
export function SkeletonCard({ className = '', lines = 3 }) {
  return (
    <div
      role="status"
      aria-label="Loading…"
      className={`op-card flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 ${className}`}
    >
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-9 w-24" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={`line-${i}`} className={`h-3.5 ${i % 2 ? 'w-2/3' : 'w-full'}`} />
      ))}
    </div>
  );
}
