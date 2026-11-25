import { Badge } from '../../components/ui/Badge.jsx';
import { ATTENDANCE_STATUS, DAY_TYPES } from './hrmsLabels.js';

/** The result of an attendance day, or the plan when it is not calculated yet. */
export function AttendanceStatusBadge({ day, dayType }) {
  if (day) {
    const status = ATTENDANCE_STATUS[day.statusCode] ?? { label: day.statusCode, tone: 'neutral' };
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <Badge tone={status.tone}>{status.label}</Badge>
        {day.needsReview && <Badge tone="warning">Check</Badge>}
        {day.hasManualOverride && <Badge tone="info">Corrected</Badge>}
      </span>
    );
  }
  if (dayType && dayType !== 'WORKDAY') {
    return <Badge tone={DAY_TYPES[dayType]?.tone ?? 'neutral'}>{DAY_TYPES[dayType]?.label ?? dayType}</Badge>;
  }
  return <Badge>Not calculated</Badge>;
}
