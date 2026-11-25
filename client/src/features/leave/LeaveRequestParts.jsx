import { Link } from 'react-router';
import { Badge } from '../../components/ui/Badge.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { REQUEST_STATUS, days, periodText } from './leaveLabels.js';

export function RequestStatusBadge({ status }) {
  const s = REQUEST_STATUS[status] ?? { label: status, tone: 'neutral' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** A list of leave requests; `showPerson` for team lists. */
export function RequestTable({ rows, showPerson = false }) {
  return (
    <Table stack>
      <TableHead>
        <Th>Request</Th>
        {showPerson && <Th>Person</Th>}
        <Th>Leave</Th>
        <Th>Dates</Th>
        <Th className="text-right">Days</Th>
        <Th>Status</Th>
      </TableHead>
      <TableBody>
        {rows.map((r) => (
          <Tr key={r.id}>
            <Td>
              <Link
                to={`/hrms/leave/requests/${r.id}`}
                className="font-mono font-medium text-ink hover:text-primary hover:underline"
              >
                {r.requestNo}
              </Link>
            </Td>
            {showPerson && (
              <Td>
                <span className="font-medium text-ink">{r.employee.displayName}</span>
                <span className="mt-0.5 block text-caption text-ink-muted">{r.employee.employeeCode}</span>
              </Td>
            )}
            <Td className="text-ink">
              {r.leaveType?.name} {!r.isPaid && <Badge>Unpaid</Badge>}
            </Td>
            <Td className="text-ink-muted">{periodText(r)}</Td>
            <Td className="text-right font-mono text-ink tabular-nums">{days(r.units)}</Td>
            <Td>
              <RequestStatusBadge status={r.status} />
            </Td>
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}
