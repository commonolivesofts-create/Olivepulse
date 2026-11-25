import { Badge } from '../../components/ui/Badge.jsx';

const STATUS = {
  VALIDATED: { label: 'Checked', tone: 'neutral' },
  SUBMITTED: { label: 'Waiting for approval', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  APPLIED: { label: 'Applied', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
};
const ROW = {
  VALID: { label: 'Ready', tone: 'success' },
  APPLIED: { label: 'Applied', tone: 'success' },
  INVALID: { label: 'Invalid', tone: 'danger' },
  DUPLICATE: { label: 'Duplicate', tone: 'warning' },
  CONFLICT: { label: 'Already has attendance', tone: 'warning' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

export function ImportStatusBadge({ status }) {
  const s = STATUS[status] ?? { label: status, tone: 'neutral' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function ImportRowBadge({ result }) {
  const s = ROW[result] ?? { label: result, tone: 'neutral' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
