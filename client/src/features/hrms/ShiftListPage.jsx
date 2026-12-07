import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Clock, Plus, Star } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { listShifts, makeDefaultShift } from './hrmsApi.js';
import { WEEKDAY_SHORT, formatMinutes } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

/** /hrms/shifts — the shift master of the active entity (spreadsheet rows 39, 40, 45). */
export function ShiftListPage() {
  useDocumentTitle('Shifts');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canManage = hasPermission('shifts.manage');

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Shifts"
        description="Working hours, breaks and weekly offs. The default shift applies to anyone without an assigned shift."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {canManage && entityId && (
              <LinkButton to={`/hrms/shifts/new?entityId=${entityId}`} variant="ink" icon={Plus}>
                New shift
              </LinkButton>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {context && !entityId && <Alert tone="info">You are not assigned to an entity yet.</Alert>}
      {entityId && <ShiftTable key={entityId} entityId={entityId} canManage={canManage} />}
    </>
  );
}

function ShiftTable({ entityId, canManage }) {
  const load = useCallback((signal) => listShifts(entityId, signal), [entityId]);
  const { data: rows, error, loading, reload } = useApiData(load);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);

  const makeDefault = async (shift) => {
    setBusy(shift.id);
    setFlash(null);
    try {
      const { message } = await makeDefaultShift(shift.id);
      setFlash({ tone: 'success', message });
      reload();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  return (
    <Panel bodyClassName="">
      {(flash || error) && (
        <Alert tone={flash?.tone ?? 'error'} className="m-3">
          {flash?.message ?? error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Clock} title="No shifts yet">
          {canManage ? 'Create the first shift; it becomes the default of this entity.' : 'No shift has been set up.'}
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack busy={loading}>
          <TableHead>
            <Th>Shift</Th>
            <Th>Hours</Th>
            <Th>Break</Th>
            <Th>Expected</Th>
            <Th>Weekly off</Th>
            <Th>Status</Th>
            {canManage && <Th>Default</Th>}
          </TableHead>
          <TableBody>
            {rows.map((shift) => (
              <Tr key={shift.id}>
                <Td>
                  {canManage ? (
                    <Link
                      to={`/hrms/shifts/${shift.id}/edit`}
                      className="font-medium text-ink hover:text-primary hover:underline"
                    >
                      {shift.name}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{shift.name}</span>
                  )}
                  <span className="mt-0.5 flex items-center gap-2 text-caption text-ink-muted">
                    <CodeChip>{shift.code}</CodeChip>
                    {shift.isDefault && <Badge tone="primary">Default</Badge>}
                  </span>
                </Td>
                <Td className="font-mono whitespace-nowrap text-ink tabular-nums">
                  {shift.startTime}–{shift.endTime}
                  {shift.isOvernight && <span className="ml-2 font-sans text-caption text-ink-muted">next day</span>}
                </Td>
                <Td className="text-ink-muted">{formatMinutes(shift.breakMinutes)}</Td>
                <Td className="text-ink-muted">{formatMinutes(shift.expectedMinutes)}</Td>
                <Td className="text-ink-muted">
                  {shift.weekdays
                    .filter((d) => d.isWeekOff)
                    .map((d) => WEEKDAY_SHORT[d.weekdayIso - 1])
                    .join(', ') || '—'}
                </Td>
                <Td>
                  <Badge tone={shift.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {shift.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                {canManage && (
                  <Td>
                    {!shift.isDefault && shift.status === 'ACTIVE' && (
                      <Button
                        variant="ghost"
                        icon={Star}
                        loading={busy === shift.id}
                        onClick={() => makeDefault(shift)}
                      >
                        Make default
                      </Button>
                    )}
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
