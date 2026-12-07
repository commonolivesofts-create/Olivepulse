import { ChevronLeft, ChevronRight } from '../../components/ui/symbols.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { monthLabel, shiftMonth } from './hrmsLabels.js';

/** Previous / next month with the month name between (for the HRMS month views). */
export function MonthNav({ month, onChange }) {
  return (
    <span className="flex items-center gap-1">
      <Button
        variant="ghost"
        icon={ChevronLeft}
        iconOnly
        label="Previous month"
        onClick={() => onChange(shiftMonth(month, -1))}
      />
      <span className="min-w-36 text-center font-medium text-ink" aria-live="polite">
        {monthLabel(month)}
      </span>
      <Button
        variant="ghost"
        icon={ChevronRight}
        iconOnly
        label="Next month"
        onClick={() => onChange(shiftMonth(month, 1))}
      />
    </span>
  );
}
