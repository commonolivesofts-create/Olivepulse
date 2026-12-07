import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { CheckCircle2, Download, Send, XCircle } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { ImportRowBadge, ImportStatusBadge } from './ImportBadges.jsx';
import { decideImport, downloadImportProblems, fetchImport, submitImport } from './hrmsApi.js';
import { useActiveEntity } from './useActiveEntity.js';
import { dayLink, timeIn } from './hrmsLabels.js';

/** /hrms/attendance-import/:id — one uploaded file: the result of every row, submit and approval (rows 104–106). */
export function AttendanceImportDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const { context } = useActiveEntity();
  const load = useCallback((signal) => fetchImport(id, signal), [id]);
  const { data: batch, error, loading, setData } = useApiData(load);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [busy, setBusy] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  useDocumentTitle(batch ? `Import #${batch.id}` : 'Attendance import');
  const entity = context?.entities.find((e) => batch && e.id === batch.entityId);
  const tz = entity?.timezone ?? 'Asia/Kolkata';

  const act = async (key, action) => {
    setBusy(key);
    setFlash(null);
    try {
      const { data, message } = await action();
      setData(data);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };
  const problems = async () => {
    try {
      await downloadImportProblems(id);
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
  };

  return (
    <>
      <BackLink to="/hrms/attendance-import">Attendance import</BackLink>
      {loading && !batch && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {batch && (
        <>
          <PageHeader
            eyebrow={`Import #${batch.id}`}
            title={batch.originalName}
            actions={
              <>
                {batch.totals.total > batch.totals.valid && (
                  <Button variant="secondary" icon={Download} onClick={problems}>
                    Download problem rows
                  </Button>
                )}
                {batch.status === 'VALIDATED' && batch.totals.valid > 0 && (
                  <Button icon={Send} loading={busy === 'submit'} onClick={() => act('submit', () => submitImport(id))}>
                    Submit {batch.totals.valid} row(s) for approval
                  </Button>
                )}
                {batch.status === 'SUBMITTED' && hasPermission('attendance_imports.approve') && (
                  <>
                    <Button variant="secondary" icon={XCircle} onClick={() => setRejecting(true)}>
                      Reject
                    </Button>
                    <Button
                      icon={CheckCircle2}
                      loading={busy === 'approve'}
                      onClick={() => act('approve', () => decideImport(id, 'APPROVE'))}
                    >
                      Approve and apply
                    </Button>
                  </>
                )}
              </>
            }
          />
          {flash && (
            <Alert tone={flash.tone} className="mb-4">
              {flash.message}
            </Alert>
          )}
          <div className="op-page">
            <Panel title="Summary" actions={<ImportStatusBadge status={batch.status} />}>
              <div className="flex flex-col gap-4">
                <StatGrid
                  columns={4}
                  items={[
                    { label: 'Rows', value: batch.totals.total },
                    { label: 'Ready', value: batch.totals.valid },
                    {
                      label: 'Invalid or duplicate',
                      value: batch.totals.invalid + batch.totals.duplicate,
                      tone: 'danger',
                    },
                    { label: 'Already have attendance', value: batch.totals.conflict, tone: 'warning' },
                  ]}
                />
                <DetailList
                  items={[
                    { label: 'Reason', value: batch.uploadReason, wide: true },
                    { label: 'Uploaded', value: `${batch.uploadedBy ?? '—'} · ${formatDateTime(batch.createdAt)}` },
                    {
                      label: 'Decision',
                      value: batch.decidedAt
                        ? `${batch.decidedBy ?? '—'} · ${formatDateTime(batch.decidedAt)}${batch.decisionRemark ? ` · “${batch.decisionRemark}”` : ''}`
                        : 'Not decided',
                    },
                  ]}
                />
                {batch.status === 'VALIDATED' && (
                  <p className="text-small text-ink-muted">
                    Only the ready rows are submitted. Fix the other rows in the file (download the problem rows) and
                    upload them again.
                  </p>
                )}
              </div>
            </Panel>
            <Panel title="Rows" bodyClassName="">
              <Table stack>
                <TableHead>
                  <Th>Row</Th>
                  <Th>Employee</Th>
                  <Th>Date</Th>
                  <Th>In</Th>
                  <Th>Out</Th>
                  <Th>Result</Th>
                  <Th>Problem</Th>
                </TableHead>
                <TableBody>
                  {batch.rows.map((r) => (
                    <Tr key={r.id}>
                      <Td className="font-mono text-ink tabular-nums">{r.rowNo}</Td>
                      <Td className="font-mono text-ink">{r.employeeCode}</Td>
                      <Td className="whitespace-nowrap text-ink-muted">
                        {r.result === 'APPLIED' && r.employeeId ? (
                          <Link
                            to={dayLink(batch.entityId, r.employeeId, r.attendanceDate)}
                            className="hover:text-primary hover:underline"
                          >
                            {formatDate(r.attendanceDate)}
                          </Link>
                        ) : (
                          formatDate(r.attendanceDate)
                        )}
                      </Td>
                      <Td className="font-mono text-ink-muted tabular-nums">{timeIn(r.inAt, tz, r.attendanceDate)}</Td>
                      <Td className="font-mono text-ink-muted tabular-nums">{timeIn(r.outAt, tz, r.attendanceDate)}</Td>
                      <Td>
                        <ImportRowBadge result={r.result} />
                      </Td>
                      <Td className="text-ink-muted">{r.errorMessage ?? '—'}</Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
            </Panel>
          </div>
          {rejecting && (
            <RejectDialog
              onClose={() => setRejecting(false)}
              onReject={async (remark) => {
                setRejecting(false);
                await act('reject', () => decideImport(id, 'REJECT', remark));
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function RejectDialog({ onClose, onReject }) {
  const [remark, setRemark] = useState('');
  const [error, setError] = useState(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Reject this file"
      description="Nothing from the file is applied. The rows stay in the history."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            icon={XCircle}
            onClick={() => (remark.trim().length < 3 ? setError('Say why the file is rejected.') : onReject(remark))}
          >
            Reject
          </Button>
        </>
      }
    >
      <TextAreaField
        label="Why"
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        error={error ?? undefined}
        maxLength={500}
      />
    </Dialog>
  );
}
