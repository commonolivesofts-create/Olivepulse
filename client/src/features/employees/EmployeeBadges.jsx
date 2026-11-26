import { Badge } from '../../components/ui/Badge.jsx';

/** Employee status plus account state: Active / Invited / Inactive. */
export function EmployeeStatusBadge({ status, accountStatus }) {
  if (status === 'INACTIVE') return <Badge tone="neutral">Inactive</Badge>;
  if (accountStatus === 'INVITED') return <Badge tone="warning">Invited</Badge>;
  return <Badge tone="success">Active</Badge>;
}

const ROLE_TONES = {
  ADMIN: 'primary',
  MANAGER: 'info',
  EMPLOYEE: 'neutral',
  HR_ADMIN: 'success',
  PAYROLL_ADMIN: 'warning',
};

export function RoleBadge({ role }) {
  if (!role) return <span className="text-ink-muted">—</span>;
  return <Badge tone={ROLE_TONES[role.code] ?? 'neutral'}>{role.name}</Badge>;
}
