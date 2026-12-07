import { useCallback, useState } from 'react';
import { Check, Download, FileText, RefreshCw, Trash2, Upload, X } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FilePicker } from '../../components/ui/Attachments.jsx';
import { checkLocalFile, formatBytes } from '../../components/ui/attachmentRules.js';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import {
  downloadEmployeeDocument,
  fetchEmployeeDocuments,
  removeEmployeeDocument,
  reviewEmployeeDocument,
  uploadEmployeeDocument,
} from './orgApi.js';
import { EXPIRY_LABELS, EXPIRY_TONES, REVIEW_LABELS, REVIEW_TONES } from './orgLabels.js';

/**
 * The document centre of an employee (Stage 11C): current documents per type, older versions, uploads waiting for
 * review and missing required documents. HR sees it on the employee page; everyone sees their own on My profile.
 */
export function EmployeeDocuments({ employeeId, className = '' }) {
  const load = useCallback((signal) => fetchEmployeeDocuments(employeeId, signal), [employeeId]);
  const { data, error, loading, reload } = useApiData(load);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  const [actionError, setActionError] = useState(null);
  const done = (message) => {
    setDialog(null);
    setFlash(message);
    reload();
  };
  const download = async (id) => {
    setActionError(null);
    try {
      await downloadEmployeeDocument(id);
    } catch (err) {
      setActionError(err.message);
    }
  };
  if (error?.status === 404) return null;
  const canUpload = data?.uploadableTypes.length > 0;
  return (
    <Panel
      title="Documents"
      description={
        data?.view === 'SELF'
          ? 'Your documents. Uploads you add are checked by HR.'
          : 'Documents by type. A new version keeps the earlier ones in the history.'
      }
      icon={FileText}
      className={className}
      bodyClassName=""
      actions={
        canUpload && (
          <Button icon={Upload} onClick={() => setDialog({ kind: 'upload' })}>
            Upload
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3 p-3">
        {flash && <Alert tone="success">{flash}</Alert>}
        {(error || actionError) && <Alert tone="error">{error?.message ?? actionError}</Alert>}
        {loading && !data && <Spinner className="p-4" />}
        {data?.missingRequired.length > 0 && (
          <Alert tone="warning">
            Missing required documents: {data.missingRequired.map((t) => t.name).join(', ')}.
          </Alert>
        )}
        {data && data.groups.length === 0 && <p className="text-small text-ink-muted">No documents yet.</p>}
      </div>
      {data && data.groups.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Document</Th>
            <Th>File</Th>
            <Th>Dates</Th>
            <Th>Status</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </TableHead>
          <TableBody>
            {data.groups.flatMap((g) => {
              const rows = [...g.current, ...g.history];
              if (rows.length === 0) {
                return [
                  <Tr key={`missing-${g.type.id}`}>
                    <Td className="font-medium text-ink">{g.type.name}</Td>
                    <Td className="text-ink-muted">—</Td>
                    <Td className="text-ink-muted">—</Td>
                    <Td>
                      <Badge tone="warning">Missing</Badge>
                    </Td>
                    <Td />
                  </Tr>,
                ];
              }
              return rows.map((d) => (
                <Tr key={d.id}>
                  <Td>
                    <span className="font-medium text-ink">{g.type.name}</span>
                    {d.title && <span className="block text-caption text-ink-muted">{d.title}</span>}
                    {data.view === 'HR' && d.visibility === 'HR_ONLY' && (
                      <span className="block text-caption text-ink-muted">HR only</span>
                    )}
                  </Td>
                  <Td className="text-ink-muted">
                    <span className="block max-w-56 truncate">{d.originalName}</span>
                    <span className="block text-caption">
                      {formatBytes(d.byteSize)} · {d.uploadedBy ?? 'Unknown'} · {formatDate(d.createdAt.slice(0, 10))}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap text-ink-muted">
                    {d.issueDate && <span className="block">Issued {formatDate(d.issueDate)}</span>}
                    {d.expiryDate && <span className="block">Expires {formatDate(d.expiryDate)}</span>}
                    {!d.issueDate && !d.expiryDate && '—'}
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {d.superseded ? (
                        <Badge tone="neutral">Older version</Badge>
                      ) : (
                        <Badge tone={REVIEW_TONES[d.reviewStatus]}>{REVIEW_LABELS[d.reviewStatus]}</Badge>
                      )}
                      {!d.superseded && d.expiryState && d.expiryState !== 'VALID' && (
                        <Badge tone={EXPIRY_TONES[d.expiryState]}>{EXPIRY_LABELS[d.expiryState]}</Badge>
                      )}
                    </div>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap justify-end gap-2">
                      <TextButton icon={Download} onClick={() => download(d.id)} label={`Download ${d.originalName}`}>
                        Download
                      </TextButton>
                      {data.canManage && d.reviewStatus === 'PENDING' && (
                        <TextButton icon={Check} onClick={() => setDialog({ kind: 'review', doc: d, type: g.type })}>
                          Review
                        </TextButton>
                      )}
                      {d.reviewStatus === 'APPROVED' &&
                        !d.superseded &&
                        data.uploadableTypes.some((t) => t.id === g.type.id) && (
                          <TextButton
                            icon={RefreshCw}
                            onClick={() => setDialog({ kind: 'upload', replaces: d, type: g.type })}
                            label={`Upload a new version of ${g.type.name}`}
                          >
                            New version
                          </TextButton>
                        )}
                      {d.canRemove && (
                        <TextButton
                          icon={Trash2}
                          onClick={() => setDialog({ kind: 'remove', doc: d, type: g.type })}
                          label={`Remove ${d.originalName}`}
                        >
                          Remove
                        </TextButton>
                      )}
                    </div>
                  </Td>
                </Tr>
              ));
            })}
          </TableBody>
        </Table>
      )}
      {dialog?.kind === 'upload' && (
        <UploadDialog
          data={data}
          replaces={dialog.replaces}
          fixedType={dialog.type}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {dialog?.kind === 'review' && (
        <ReviewDialog doc={dialog.doc} type={dialog.type} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === 'remove' && (
        <RemoveDialog doc={dialog.doc} type={dialog.type} onClose={() => setDialog(null)} onDone={done} />
      )}
    </Panel>
  );
}

function UploadDialog({ data, replaces, fixedType, onClose, onDone }) {
  const [typeId, setTypeId] = useState(String(fixedType?.id ?? data.uploadableTypes[0]?.id ?? ''));
  const type = data.uploadableTypes.find((t) => String(t.id) === typeId);
  const [v, setV] = useState({ title: '', issueDate: '', expiryDate: '', visibility: 'EMPLOYEE' });
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const pick = ([chosen]) => {
    const problem = checkLocalFile(chosen);
    setFormError(problem);
    setFile(problem ? null : chosen);
  };
  const save = async () => {
    if (!file) {
      setFormError('Choose a file to upload.');
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const result = await uploadEmployeeDocument(data.employee.id, file, {
        documentTypeId: typeId,
        title: v.title,
        issueDate: v.issueDate,
        expiryDate: type?.hasExpiry ? v.expiryDate : '',
        visibility: data.canManage && !type?.hrOnly ? v.visibility : '',
        replacesDocumentId: replaces?.id,
      });
      onDone(result.message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={replaces ? `New version of ${fixedType.name}` : 'Upload a document'}
      description={
        data.canManage
          ? 'PDF, picture or Office file, at most 10 MB.'
          : 'PDF, picture or Office file, at most 10 MB. HR checks it before it counts.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Upload} onClick={save} loading={saving}>
            Upload
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <SelectField
            label="Document type"
            value={typeId}
            onChange={(e) => setTypeId(e.target.value)}
            options={data.uploadableTypes.map((t) => ({ value: String(t.id), label: t.name }))}
            disabled={Boolean(replaces)}
            error={errors.documentTypeId}
          />
          <TextField
            label="Title (optional)"
            value={v.title}
            onChange={set('title')}
            maxLength={150}
            error={errors.title}
          />
          <TextField
            label="Issue date (optional)"
            type="date"
            value={v.issueDate}
            onChange={set('issueDate')}
            error={errors.issueDate}
          />
          {type?.hasExpiry && (
            <TextField
              label="Expiry date"
              type="date"
              value={v.expiryDate}
              onChange={set('expiryDate')}
              error={errors.expiryDate}
            />
          )}
          {data.canManage && !type?.hrOnly && (
            <SelectField
              label="Who can see it"
              value={v.visibility}
              onChange={set('visibility')}
              options={[
                { value: 'EMPLOYEE', label: 'HR and the employee' },
                { value: 'HR_ONLY', label: 'HR only' },
              ]}
              error={errors.visibility}
            />
          )}
        </FormGrid>
        {type?.hrOnly && <p className="text-small text-ink-muted">This type of document is visible to HR only.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <FilePicker onPick={pick} multiple={false} label={file ? 'Choose another file' : 'Choose file'} />
          {file && (
            <span className="text-small text-ink">
              {file.name} <span className="text-ink-muted">({formatBytes(file.size)})</span>
            </span>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function ReviewDialog({ doc, type, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(null);
  const decide = async (decision) => {
    setSaving(decision);
    setErrors({});
    setFormError(null);
    try {
      onDone((await reviewEmployeeDocument(doc.id, decision, reason)).message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(null);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Review ${type.name}`}
      description={`${doc.originalName}, uploaded by ${doc.uploadedBy ?? 'the employee'}. Download it to check it first.`}
      footer={
        <>
          <Button variant="secondary" icon={X} onClick={() => decide('REJECT')} loading={saving === 'REJECT'}>
            Reject
          </Button>
          <Button icon={Check} onClick={() => decide('APPROVE')} loading={saving === 'APPROVE'}>
            Approve
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextAreaField
          label="Reason (needed to reject)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

function RemoveDialog({ doc, type, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const remove = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      onDone((await removeEmployeeDocument(doc.id, reason)).message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Remove ${type.name}?`}
      description={`${doc.originalName} will be hidden. It stays in the records.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" icon={Trash2} onClick={remove} loading={saving}>
            Remove
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextAreaField
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}
