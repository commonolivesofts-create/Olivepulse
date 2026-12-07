import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Download, FileSpreadsheet, Upload } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { ImportStatusBadge } from './ImportBadges.jsx';
import { downloadImportTemplate, listImports, uploadImport } from './hrmsApi.js';
import { useActiveEntity } from './useActiveEntity.js';

/** /hrms/attendance-import — Excel attendance import: template, upload, history (spreadsheet rows 103–106). */
export function AttendanceImportPage() {
  useDocumentTitle('Attendance import');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [flash, setFlash] = useState(null);

  const template = async () => {
    setFlash(null);
    try {
      await downloadImportTemplate(entityId);
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Attendance import"
        description="Register verified attendance from Excel, e.g. when the device was down. Nothing is applied until the file is approved."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {entityId && (
              <Button variant="secondary" icon={Download} onClick={template}>
                Download template
              </Button>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      {entityId && (
        <div className="op-page">
          <UploadPanel key={`up-${entityId}`} entityId={entityId} />
          <History key={`h-${entityId}`} entityId={entityId} />
        </div>
      )}
    </>
  );
}

function UploadPanel({ entityId }) {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const errs = {};
    if (!file) errs.file = 'Choose the Excel file.';
    if (reason.trim().length < 3) errs.reason = 'Give the reason for the import.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    setFormError(null);
    try {
      const { data, message } = await uploadImport(entityId, reason, file);
      navigate(`/hrms/attendance-import/${data.id}`, { state: { flash: { tone: 'success', message } } });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <Panel
        title="Upload a file"
        description="Every row is checked; you see the result before submitting."
        icon={Upload}
      >
        <div className="flex flex-col gap-3">
          {formError && <Alert tone="error">{formError}</Alert>}
          <FormGrid>
            <TextField
              label="Excel file (.xlsx)"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              error={errors.file}
              hint="Use the downloaded template. At most 2 MB and 2000 rows."
            />
            <TextField
              label="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              error={errors.reason ?? errors['query.reason']}
              maxLength={500}
              hint="Why this attendance is entered from a file, e.g. “Device down 2–4 Nov”."
            />
          </FormGrid>
          <div>
            <Button type="submit" icon={Upload} loading={busy}>
              Upload and check
            </Button>
          </div>
        </div>
      </Panel>
    </form>
  );
}

function History({ entityId }) {
  const load = useCallback((signal) => listImports(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  return (
    <Panel title="Imports" icon={FileSpreadsheet} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={FileSpreadsheet} title="No imports yet" />}
      {rows && rows.length > 0 && (
        <Table stack busy={loading}>
          <TableHead>
            <Th>File</Th>
            <Th>Uploaded</Th>
            <Th>Rows</Th>
            <Th>Ready</Th>
            <Th>Problems</Th>
            <Th>Status</Th>
          </TableHead>
          <TableBody>
            {rows.map((b) => (
              <Tr key={b.id}>
                <Td>
                  <Link
                    to={`/hrms/attendance-import/${b.id}`}
                    className="font-medium text-ink hover:text-primary hover:underline"
                  >
                    {b.originalName}
                  </Link>
                  <span className="mt-0.5 block text-caption text-ink-muted">
                    #{b.id} · {b.uploadReason}
                  </span>
                </Td>
                <Td className="text-ink-muted">
                  {b.uploadedBy ?? '—'} · {formatDateTime(b.createdAt)}
                </Td>
                <Td className="font-mono text-ink tabular-nums">{b.totals.total}</Td>
                <Td className="font-mono text-ink tabular-nums">{b.totals.valid}</Td>
                <Td className="font-mono text-ink-muted tabular-nums">
                  {b.totals.invalid + b.totals.duplicate + b.totals.conflict}
                </Td>
                <Td>
                  <ImportStatusBadge status={b.status} />
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
