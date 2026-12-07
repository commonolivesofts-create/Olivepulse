import { useCallback, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { Check, FileText, History, X } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { FileList, FilePicker } from '../../components/ui/Attachments.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import {
  attachHrRequestFile,
  cancelHrRequest,
  decideHrRequest,
  fetchHrRequest,
  applyHrRequest,
  hrRequestFileUrl,
  removeHrRequestFile,
} from './requestsApi.js';
import { ACTION_LABELS, REQUEST_STATUS, describeDetails, period } from './requestLabels.js';

/** /hrms/requests/:id — one request: details, steps, files, history and the actions allowed (row 129). */
export function HrRequestPage() {
  const { id } = useParams();
  const location = useLocation();
  const load = useCallback((signal) => fetchHrRequest(id, signal), [id]);
  const { data: r, error, loading, reload } = useApiData(load);
  useDocumentTitle(r ? r.requestNo : 'Request');
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [dialog, setDialog] = useState(null);

  const act = async (key, fn) => {
    setBusy(key);
    setActionError(null);
    try {
      setFlash((await fn()).message);
      reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  };
  const upload = (files) =>
    files.reduce((p, file) => p.then(() => act('upload', () => attachHrRequestFile(id, file))), Promise.resolve());

  return (
    <>
      <BackLink to={r?.can.decide ? '/hrms/approvals' : '/hrms/requests'}>
        {r?.can.decide ? 'My approvals' : 'My requests'}
      </BackLink>
      {loading && !r && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {r && (
        <>
          <PageHeader
            eyebrow={`HRMS · ${r.type.name}`}
            title={r.requestNo}
            description={`${r.employee.displayName} · ${r.entity.name}`}
            actions={
              <div className="flex flex-wrap gap-2">
                {r.can.decide && (
                  <>
                    <Button variant="secondary" icon={X} onClick={() => setDialog('REJECT')}>
                      Reject
                    </Button>
                    <Button icon={Check} onClick={() => setDialog('APPROVE')}>
                      Approve
                    </Button>
                  </>
                )}
                {r.can.apply && (
                  <Button
                    variant="secondary"
                    onClick={() => act('apply', () => applyHrRequest(r.id))}
                    loading={busy === 'apply'}
                  >
                    Apply again
                  </Button>
                )}
                {r.can.cancel && (
                  <Button variant="secondary" onClick={() => setDialog('CANCEL')}>
                    Cancel request
                  </Button>
                )}
              </div>
            }
          />
          <div className="flex flex-col gap-4">
            {flash && <Alert tone="success">{flash}</Alert>}
            {actionError && <Alert tone="error">{actionError}</Alert>}
            {r.can.decide && r.can.onBehalfOf && (
              <Alert tone="info">You decide this as a delegate of {r.can.onBehalfOf}.</Alert>
            )}
            {r.status === 'APPROVED' && r.applyResult?.error && !r.applied && (
              <Alert tone="warning">Approved, but not applied yet: {r.applyResult.error}</Alert>
            )}
            {r.applied && r.applyResult?.summary && <Alert tone="info">{r.applyResult.summary}</Alert>}
            {r.needsAttachment && r.attachments.length === 0 && r.status === 'PENDING' && (
              <Alert tone="warning">This request needs an attachment before it can be approved.</Alert>
            )}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel title="Request">
                <DetailList
                  items={[
                    {
                      label: 'Status',
                      value: (
                        <Badge tone={REQUEST_STATUS[r.status].tone}>
                          {REQUEST_STATUS[r.status].label}
                          {r.status === 'PENDING' && r.steps.total > 1
                            ? ` · step ${r.steps.current} of ${r.steps.total}`
                            : ''}
                        </Badge>
                      ),
                    },
                    { label: 'Type', value: r.type.name },
                    { label: 'Dates', value: period(r) },
                    ...(describeDetails(r.type.kind, r.details, r.shift?.name)
                      ? [{ label: 'Details', value: describeDetails(r.type.kind, r.details, r.shift?.name) }]
                      : []),
                    { label: 'Reason', value: r.reason },
                    { label: 'Sent', value: formatDateTime(r.createdAt) },
                  ]}
                />
              </Panel>
              <Panel
                title="Files"
                icon={FileText}
                actions={r.can.attach && <FilePicker onPick={upload} loading={busy === 'upload'} label="Attach file" />}
              >
                <FileList
                  files={r.attachments.map((f) => ({ ...f, href: hrRequestFileUrl(r.id, f.id) }))}
                  onRemove={(file) => act(`remove-${file.id}`, () => removeHrRequestFile(r.id, file.id))}
                  removingId={busy?.startsWith('remove-') ? Number(busy.slice(7)) : null}
                  emptyText={r.can.attach ? 'No files yet. Attach e.g. a screenshot or a note.' : 'No files.'}
                />
              </Panel>
              <Panel title="History" icon={History} className="lg:col-span-2">
                <ol className="flex flex-col gap-3">
                  {r.history.map((h) => (
                    <li key={h.id} className="flex flex-col gap-0.5 border-l-2 border-line pl-3">
                      <span className="text-small text-ink">
                        <span className="font-medium">{ACTION_LABELS[h.action] ?? h.action}</span>
                        {h.stepOrder ? ` · step ${h.stepOrder}` : ''} · {h.actor ?? 'Unknown'}
                        {h.onBehalfOf ? ` for ${h.onBehalfOf}` : ''}
                      </span>
                      <span className="text-caption text-ink-muted">{formatDateTime(h.at)}</span>
                      {h.remark && <span className="text-small text-ink-muted">{h.remark}</span>}
                    </li>
                  ))}
                </ol>
              </Panel>
            </div>
          </div>
          {dialog && (
            <ActionDialog
              kind={dialog}
              requestNo={r.requestNo}
              onClose={() => setDialog(null)}
              onConfirm={async (text) => {
                const run =
                  dialog === 'CANCEL' ? () => cancelHrRequest(r.id, text) : () => decideHrRequest(r.id, dialog, text);
                setDialog(null);
                await act(dialog, run);
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function ActionDialog({ kind, requestNo, onClose, onConfirm }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const labels = {
    APPROVE: { title: `Approve ${requestNo}?`, field: 'Remark (optional)', button: 'Approve', icon: Check },
    REJECT: { title: `Reject ${requestNo}?`, field: 'Reason for rejecting', button: 'Reject', icon: X },
    CANCEL: { title: `Cancel ${requestNo}?`, field: 'Reason for cancelling', button: 'Cancel request', icon: X },
  }[kind];
  return (
    <Dialog
      open
      onClose={onClose}
      title={labels.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            variant={kind === 'APPROVE' ? 'primary' : 'danger'}
            icon={labels.icon}
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await onConfirm(text);
            }}
          >
            {labels.button}
          </Button>
        </>
      }
    >
      <TextAreaField label={labels.field} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
    </Dialog>
  );
}
