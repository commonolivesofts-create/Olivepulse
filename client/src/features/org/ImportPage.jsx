import { useState } from 'react';
import { Download, FileSpreadsheet, Upload } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { FilePicker } from '../../components/ui/Attachments.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { formatBytes } from '../../components/ui/attachmentRules.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { downloadImportTemplate, runOrgImport } from './orgApi.js';
import { IMPORT_KINDS } from './orgLabels.js';

const MAX_BYTES = 5 * 1024 * 1024;

/** /hrms/import — Excel / CSV import of organisation lists and employees with a preview (row 23). */
export function ImportPage() {
  useDocumentTitle('Import');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error: entityError } = useActiveEntity();
  const kinds = IMPORT_KINDS.filter((k) =>
    k.type === 'employees'
      ? hasPermission('employees.create') && hasPermission('entities.manage')
      : hasPermission('org_masters.manage'),
  );
  const [type, setType] = useState(kinds[0]?.type ?? '');
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState(null);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(null);

  const reset = () => {
    setResult(null);
    setMessage(null);
    setFormError(null);
  };
  const choose = ([chosen]) => {
    reset();
    if (!chosen) return;
    if (!/\.(xlsx|csv)$/i.test(chosen.name)) return setFormError('Choose an .xlsx or .csv file.');
    if (chosen.size > MAX_BYTES) return setFormError('The file is larger than 5 MB.');
    setFile(chosen);
  };
  const run = async (mode) => {
    if (!file) return setFormError('Choose a file first.');
    setBusy(mode);
    setFormError(null);
    try {
      const response = await runOrgImport(file, { type, entityId, mode });
      setResult(response.data);
      setMessage(response.message);
      if (response.data.imported) setFile(null);
    } catch (err) {
      setFormError(err.message);
      setResult(null);
    } finally {
      setBusy(null);
    }
  };
  const template = async () => {
    setFormError(null);
    try {
      await downloadImportTemplate(type);
    } catch (err) {
      setFormError(err.message);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS · Organisation"
        title="Import"
        description="Set up organisation lists and employees from a spreadsheet. Check the preview first; nothing is saved until every row is valid."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {entityError && <Alert tone="error">{entityError.message}</Alert>}
      <Panel title="File" icon={FileSpreadsheet}>
        <div className="flex flex-col gap-4">
          <FormGrid>
            <SelectField
              label="What to import"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                reset();
              }}
              options={kinds.map((k) => ({ value: k.type, label: k.label }))}
            />
          </FormGrid>
          {type === 'employees' && (
            <p className="text-small text-ink-muted">
              People are assigned to the selected entity from their joining date. No invitation emails are sent: send
              them from each employee’s page.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" icon={Download} onClick={template} disabled={!type}>
              Download template
            </Button>
            <FilePicker onPick={choose} multiple={false} label={file ? 'Choose another file' : 'Choose file'} />
            {file && (
              <span className="text-small text-ink-muted">
                {file.name} ({formatBytes(file.size)})
              </span>
            )}
          </div>
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => run('PREVIEW')}
              loading={busy === 'PREVIEW'}
              disabled={!file || !entityId}
            >
              Check file
            </Button>
            <Button
              icon={Upload}
              onClick={() => run('IMPORT')}
              loading={busy === 'IMPORT'}
              disabled={!file || !entityId || !result || result.errors > 0}
            >
              Import
            </Button>
          </div>
        </div>
      </Panel>

      {result && (
        <Panel title={result.imported ? 'Imported' : 'Preview'} className="mt-4" bodyClassName="">
          <div className="flex flex-col gap-3 p-4">
            {message && (
              <Alert tone={result.imported ? 'success' : result.errors ? 'warning' : 'info'}>{message}</Alert>
            )}
            <StatGrid
              columns={3}
              items={[
                { label: 'Rows', value: result.total },
                { label: 'Valid', value: result.valid, tone: 'success' },
                { label: 'With errors', value: result.errors, tone: 'danger' },
              ]}
            />
            {!result.imported && result.errors > 0 && (
              <p className="text-small text-ink-muted">Correct the rows below in your file and check it again.</p>
            )}
          </div>
          <Table stack>
            <TableHead>
              <Th>Row</Th>
              <Th>Result</Th>
              <Th>Details</Th>
            </TableHead>
            <TableBody>
              {result.rows.map((r) => (
                <Tr key={r.rowNo}>
                  <Td className="font-mono">{r.rowNo}</Td>
                  <Td>
                    <Badge tone={r.result === 'OK' ? 'success' : 'danger'}>{r.result === 'OK' ? 'OK' : 'Error'}</Badge>
                  </Td>
                  <Td className={r.result === 'OK' ? 'text-ink' : 'text-danger-text'}>{r.label ?? r.message}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </>
  );
}
