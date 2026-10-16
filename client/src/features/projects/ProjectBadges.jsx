import { Badge } from '../../components/ui/Badge.jsx';
import { priority, projectStatus } from './projectLabels.js';

/** Project status pill; archived projects say so instead. */
export function ProjectStatusBadge({ status, archived = false }) {
  if (archived) return <Badge tone="neutral">Archived</Badge>;
  const { label, tone } = projectStatus(status);
  return <Badge tone={tone}>{label}</Badge>;
}

export function PriorityBadge({ value }) {
  const { label, tone } = priority(value);
  return <Badge tone={tone}>{label}</Badge>;
}
