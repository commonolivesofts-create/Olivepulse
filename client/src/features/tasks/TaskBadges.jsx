import { Badge } from '../../components/ui/Badge.jsx';
import { taskStatus } from './taskLabels.js';

export function TaskStatusBadge({ status }) {
  const { label, tone } = taskStatus(status);
  return <Badge tone={tone}>{label}</Badge>;
}

/** Shown next to the due date when it has passed and the task is still open. */
export function OverdueBadge() {
  return <Badge tone="danger">Overdue</Badge>;
}
