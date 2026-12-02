/**
 * The filter row above a list or report (Stage 5F): search, filters and actions on one line that wraps.
 * On phones the filters sit two per row (a search box takes the whole row), so a long filter bar does not
 * push the list far down. `extra` is shown under the row (e.g. "More filters", the chosen period, an error).
 * @param {{ children: import('react').ReactNode, extra?: import('react').ReactNode }} props
 */
export function FilterBar({ children, extra }) {
  return (
    <div className="flex flex-col gap-2 border-b border-line/70 px-4 pt-3.5 pb-3">
      <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap [&>*:has(input[type=search])]:col-span-2 sm:[&>*:has(input[type=search])]:min-w-64 sm:[&>*:has(input[type=search])]:flex-1">
        {children}
      </div>
      {extra}
    </div>
  );
}
