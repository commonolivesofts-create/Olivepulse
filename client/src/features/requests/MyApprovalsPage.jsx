import { useCallback, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { RequestTable } from './MyRequestsPage.jsx';
import { listMyApprovals } from './requestsApi.js';
import { KIND_LABELS } from './requestLabels.js';

/** /hrms/approvals — every pending request waiting for me, leave included (row 125). */
export function MyApprovalsPage() {
  useDocumentTitle('My approvals');
  const [kind, setKind] = useState('');
  const load = useCallback((signal) => listMyApprovals({ kind }, signal), [kind]);
  const { data, error, loading } = useApiData(load);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Requests"
        title="My approvals"
        description="Requests waiting for your decision, oldest first — including those of people who delegated their approvals to you."
      />
      <FilterBar>
        <FilterSelect
          label="Type"
          value={kind}
          onChange={setKind}
          options={[
            { value: '', label: 'All' },
            { value: 'LEAVE', label: 'Leave' },
            ...Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
          ]}
        />
      </FilterBar>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <EmptyState icon={CheckCheck} title="Nothing waiting">
          New requests appear here when they need your decision.
        </EmptyState>
      )}
      {data && data.length > 0 && <RequestTable rows={data} showEmployee />}
    </>
  );
}
