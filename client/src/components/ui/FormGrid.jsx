/**
 * The field layout of every form (redesign 25 Nov 2026). Columns follow the width of the card it is in, not the
 * window (container queries), so a form fills a wide screen and still fits a half-width card or a phone:
 * 1 column, 2 from 512 px, 3 from 768 px, 4 from 1024 px of card width.
 *
 * Wide fields: give them `className="col-span-full"`. Text areas, checkboxes groups and file lists are always full
 * width (see .op-fields in styles/index.css), so long text is never squeezed into a narrow column.
 *
 * @param {{ children: import('react').ReactNode, className?: string }} props
 */
export function FormGrid({ children, className = '' }) {
  return (
    <div className="@container">
      <div
        className={`op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4 ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
