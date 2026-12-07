import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { FileClock } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { fetchExpiringDocuments } from './orgApi.js';
import { EXPIRY_LABELS, EXPIRY_TONES } from './orgLabels.js';

/** /hrms/expiring-documents — documents of people in scope that have expired or expire soon (row 35). */
export function ExpiringDocumentsPage() {
  useDocumentTitle('Expiring documents');
  const [days, setDays] = useState('30');
  const load = useCallback((signal) => fetchExpiringDocuments({ days }, signal), [days]);
  const { data, error, loading } = useApiData(load);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Documents"
        title="Expiring documents"
        description="Current documents of active people that have expired or expire soon. Upload a new version on the person's page."
      />
      <FilterBar>
        <FilterSelect
          label="Expiring within"
          value={days}
          onChange={setDays}
          options={[
            { value: '0', label: 'Expired only' },
            { value: '30', label: '30 days' },
            { value: '60', label: '60 days' },
            { value: '90', label: '90 days' },
          ]}
        />
      </FilterBar>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && data.length === 0 && (
        <EmptyState icon={FileClock} title="Nothing expiring">
          No current document has expired or expires in this period.
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <Table busy={loading}>
          <TableHead>
            <Th>Employee</Th>
            <Th>Document</Th>
            <Th>Expires</Th>
            <Th>Status</Th>
          </TableHead>
          <TableBody>
            {data.map((d) => (
              <Tr key={d.id}>
                <Td>
                  <Link to={`/employees/${d.employee.id}`} className="font-medium text-primary hover:underline">
                    {d.employee.displayName}
                  </Link>{' '}
                  <CodeChip>{d.employee.employeeCode}</CodeChip>
                </Td>
                <Td>
                  {d.documentType.name}
                  {d.title && <span className="block text-caption text-ink-muted">{d.title}</span>}
                </Td>
                <Td className="whitespace-nowrap">{formatDate(d.expiryDate)}</Td>
                <Td>
                  <Badge tone={EXPIRY_TONES[d.expiryState]}>{EXPIRY_LABELS[d.expiryState]}</Badge>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
