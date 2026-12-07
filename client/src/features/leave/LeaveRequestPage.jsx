import { useCallback, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { CalendarDays, CheckCircle2, History, Paperclip, XCircle } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FileList, FilePicker } from '../../components/ui/Attachments.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { RequestStatusBadge } from './LeaveRequestParts.jsx';
import {
  attachLeaveFile,
  cancelLeave,
  decideLeave,
  fetchLeaveRequest,
  leaveFileUrl,
  removeLeaveFile,
} from './leaveApi.js';
import { PART_LABEL, REQUEST_STATUS, days, periodText } from './leaveLabels.js';

/** /hrms/leave/requests/:id — one leave request: details, days, history, files, and the actions allowed. */
export function LeaveRequestPage() {
  const { id } = useParams();
  const location = useLocation();
  const { me } = useAuth();
  const load = useCallback((signal) => fetchLeaveRequest(id, signal), [id]);
  const { data: r, error, loading, setData } = useApiData(load);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(null);
  useDocumentTitle(r ? `Leave ${r.requestNo}` : 'Leave request');
  const own = r && r.employee.id === Number(me.employee.id);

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
  const upload = (files) =>
    files.reduce((p, file) => p.then(() => act('upload', () => attachLeaveFile(id, file))), Promise.resolve());

  return (
    <>
      <BackLink to={own ? '/hrms/my-leave' : '/hrms/leave/approvals'}>{own ? 'My leave' : 'Leave approvals'}</BackLink>
      {loading && !r && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {r && (
        <>
          <PageHeader
            eyebrow={`HRMS · Leave · ${r.requestNo}`}
            title={own ? `${r.leaveType.name}` : `${r.employee.displayName} · ${r.leaveType.name}`}
            actions={
              <>
                {r.can.cancel && (
                  <Button variant="secondary" icon={XCircle} onClick={() => setDialog('cancel')}>
                    Cancel leave
                  </Button>
                )}
                {r.can.decide && (
                  <>
                    <Button variant="secondary" icon={XCircle} onClick={() => setDialog('reject')}>
                      Reject
                    </Button>
                    <Button
                      icon={CheckCircle2}
                      loading={busy === 'approve'}
                      onClick={() => act('approve', () => decideLeave(id, 'APPROVE'))}
                    >
                      Approve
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
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel title="Request" actions={<RequestStatusBadge status={r.status} />}>
              <DetailList
                items={[
                  { label: 'Person', value: `${r.employee.displayName} (${r.employee.employeeCode})` },
                  { label: 'Leave type', value: `${r.leaveType.name}${r.isPaid ? '' : ' · unpaid'}` },
                  { label: 'Dates', value: periodText(r) },
                  { label: 'Days', value: days(r.units) },
                  { label: 'Reason', value: r.reason, wide: true },
                  {
                    label: 'Decision',
                    value: r.decidedAt
                      ? `${REQUEST_STATUS[r.status === 'CANCELLED' ? 'APPROVED' : r.status]?.label ?? r.status} by ${r.approver} · ${formatDateTime(r.decidedAt)}${r.decisionRemark ? ` · “${r.decisionRemark}”` : ''}`
                      : '—',
                    wide: true,
                  },
                  ...(r.cancelledAt
                    ? [
                        {
                          label: 'Cancelled',
                          value: `${formatDateTime(r.cancelledAt)} · “${r.cancelReason}”`,
                          wide: true,
                        },
                      ]
                    : []),
                ]}
              />
            </Panel>
            <Panel title="Days" icon={CalendarDays}>
              <ul className="divide-y divide-line">
                {r.days.map((d) => (
                  <li key={d.date} className="flex items-center justify-between gap-2 py-1.5">
                    <span className={d.active ? 'text-ink' : 'text-ink-muted line-through'}>{formatDate(d.date)}</span>
                    <span className="flex items-center gap-2 text-small text-ink-muted">
                      {d.units === 0 ? 'Not counted' : PART_LABEL[d.part]}
                      <span className="font-mono text-ink tabular-nums">{days(d.units)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel
              title="Files"
              icon={Paperclip}
              actions={r.can.attach && <FilePicker onPick={upload} loading={busy === 'upload'} label="Attach file" />}
            >
              <FileList
                files={r.attachments.map((f) => ({ ...f, href: leaveFileUrl(r.id, f.id) }))}
                onRemove={(file) => act(`remove-${file.id}`, () => removeLeaveFile(r.id, file.id))}
                removingId={busy?.startsWith('remove-') ? Number(busy.slice(7)) : null}
                emptyText={r.can.attach ? 'No files yet. Attach e.g. a medical certificate.' : 'No files.'}
              />
            </Panel>
            <Panel title="History" icon={History}>
              <ol className="divide-y divide-line">
                {r.history.map((h, i) => (
                  <li key={i} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
                    <span className="flex items-center gap-2">
                      <RequestStatusBadge status={h.toStatus} />
                      <span className="text-small text-ink-muted">
                        {h.actor ?? '—'} · {formatDateTime(h.createdAt)}
                      </span>
                    </span>
                    {h.remark && <span className="text-small text-ink">“{h.remark}”</span>}
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
          {dialog && (
            <ReasonDialog
              kind={dialog}
              onClose={() => setDialog(null)}
              onConfirm={async (text) => {
                setDialog(null);
                await act(dialog, () =>
                  dialog === 'cancel' ? cancelLeave(id, text) : decideLeave(id, 'REJECT', text),
                );
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function ReasonDialog({ kind, onClose, onConfirm }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const cancel = kind === 'cancel';
  return (
    <Dialog
      open
      onClose={onClose}
      title={cancel ? 'Cancel this leave' : 'Reject this leave'}
      description={cancel ? 'Approved days are given back to the balance.' : 'The person sees your reason.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            variant="danger"
            icon={XCircle}
            onClick={() => (text.trim().length < 3 ? setError('Give the reason.') : onConfirm(text))}
          >
            {cancel ? 'Cancel leave' : 'Reject'}
          </Button>
        </>
      }
    >
      <TextAreaField
        label="Reason"
        value={text}
        onChange={(e) => setText(e.target.value)}
        error={error ?? undefined}
        maxLength={500}
      />
    </Dialog>
  );
}
