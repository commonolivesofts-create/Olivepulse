import { useCallback, useState } from 'react';
import { Download, Users } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest, downloadFile } from '../../services/apiClient.js';
import { formatDate } from '../../utils/format.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { listOrgMaster } from './orgApi.js';

const q = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();

/** /hrms/people-report — employee and organisation report (Stage 14A, row 172). */
export function PeopleReportPage() {
  useDocumentTitle('People report');
  const { context, entityId, setEntityId, error: entityError } = useActiveEntity();
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Reports"
        title="People report"
        description="Everyone in the entity with their designation, department, location, type and grade from the employment record. Work details only — no personal, statutory or salary data."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {entityError && <Alert tone="error">{entityError.message}</Alert>}
      {entityId && <Report key={entityId} entityId={entityId} />}
    </>
  );
}

const useMaster = (kind, entityId) => {
  const load = useCallback((signal) => listOrgMaster(kind, { entityId }, signal), [kind, entityId]);
  return useApiData(load).data ?? [];
};

function Report({ entityId }) {
  const [f, setF] = useState({ status: 'ACTIVE', departmentId: '', locationId: '', designationId: '' });
  const params = { entityId, ...f };
  const query = q(params);
  const load = useCallback((signal) => apiRequest(`/hrms/reports/people?${query}`, { signal }), [query]);
  const { data, error, loading } = useApiData(load);
  const departments = useMaster('departments', entityId);
  const locations = useMaster('locations', entityId);
  const designations = useMaster('designations', entityId);
  const [downloadError, setDownloadError] = useState(null);
  const options = (list) => [{ value: '', label: 'All' }, ...list.map((m) => ({ value: String(m.id), label: m.name }))];
  const set = (key) => (value) => setF((p) => ({ ...p, [key]: value }));

  return (
    <>
      <FilterBar>
        <FilterSelect
          label="Status"
          value={f.status}
          onChange={set('status')}
          options={[
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
            { value: 'ALL', label: 'All' },
          ]}
        />
        <FilterSelect
          label="Department"
          value={f.departmentId}
          onChange={set('departmentId')}
          options={options(departments)}
        />
        <FilterSelect label="Location" value={f.locationId} onChange={set('locationId')} options={options(locations)} />
        <FilterSelect
          label="Designation"
          value={f.designationId}
          onChange={set('designationId')}
          options={options(designations)}
        />
        <Button
          variant="secondary"
          icon={Download}
          onClick={async () => {
            setDownloadError(null);
            try {
              await downloadFile(`/hrms/reports/people?${q({ ...params, format: 'xlsx' })}`);
            } catch (err) {
              setDownloadError(err.message);
            }
          }}
        >
          Excel
        </Button>
      </FilterBar>
      {(error || downloadError) && <Alert tone="error">{error?.message ?? downloadError}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.rows.length === 0 && <EmptyState icon={Users} title="Nobody matches these filters" />}
      {data && data.rows.length > 0 && (
        <Table busy={loading}>
          <TableHead>
            <Th>Employee</Th>
            <Th>Designation</Th>
            <Th>Department</Th>
            <Th>Location</Th>
            <Th>Type · grade</Th>
            <Th>Manager</Th>
            <Th>Joined</Th>
          </TableHead>
          <TableBody>
            {data.rows.map((r) => (
              <Tr key={r.employeeId}>
                <Td>
                  <span className="font-medium text-ink">{r.name}</span> <CodeChip>{r.employeeCode}</CodeChip>
                  <span className="mt-1 flex gap-1">
                    {r.status !== 'ACTIVE' && <Badge>Inactive</Badge>}
                    {r.employmentStatus && <Badge tone="info">{r.employmentStatus}</Badge>}
                  </span>
                </Td>
                <Td>{r.designation ?? '—'}</Td>
                <Td>{r.department ?? '—'}</Td>
                <Td>{r.location ?? '—'}</Td>
                <Td className="text-ink-muted">{[r.employeeType, r.grade].filter(Boolean).join(' · ') || '—'}</Td>
                <Td className="text-ink-muted">{r.manager ?? '—'}</Td>
                <Td className="whitespace-nowrap text-ink-muted">{r.joiningDate ? formatDate(r.joiningDate) : '—'}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
