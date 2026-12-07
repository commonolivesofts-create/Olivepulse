import { Link } from 'react-router';
import { Building2, Plus } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { listEntities } from './hrmsApi.js';
import { entityTypeLabel } from './hrmsLabels.js';

const load = (signal) => listEntities(signal);

/** /hrms/entities — the entity master (spreadsheet row 8). */
export function EntityListPage() {
  useDocumentTitle('Entities');
  const { hasPermission } = useAuth();
  const { data: rows, error, loading } = useApiData(load);

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Entities"
        description="The organisations of the group. Shifts, holidays and attendance are kept separately for each."
        actions={
          hasPermission('entities.manage') && (
            <LinkButton to="/hrms/entities/new" variant="ink" icon={Plus}>
              New entity
            </LinkButton>
          )
        }
      />
      <Panel bodyClassName="">
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows && rows.length === 0 && <EmptyState icon={Building2} title="No entities yet" />}
        {rows && rows.length > 0 && (
          <Table stack>
            <TableHead>
              <Th>Entity</Th>
              <Th>Type</Th>
              <Th>Time zone</Th>
              <Th>Employees today</Th>
              <Th>Status</Th>
            </TableHead>
            <TableBody>
              {rows.map((entity) => (
                <Tr key={entity.id}>
                  <Td>
                    {hasPermission('entities.manage') ? (
                      <Link
                        to={`/hrms/entities/${entity.id}/edit`}
                        className="font-medium text-ink hover:text-primary hover:underline"
                      >
                        {entity.name}
                      </Link>
                    ) : (
                      <span className="font-medium text-ink">{entity.name}</span>
                    )}
                    <span className="mt-0.5 flex items-center gap-2 text-caption text-ink-muted">
                      <CodeChip>{entity.code}</CodeChip>
                    </span>
                  </Td>
                  <Td className="text-ink-muted">{entityTypeLabel(entity.entityType)}</Td>
                  <Td className="text-ink-muted">{entity.timezone.replaceAll('_', ' ')}</Td>
                  <Td className="font-mono text-ink tabular-nums">{entity.assignedCount}</Td>
                  <Td>
                    <Badge tone={entity.status === 'ACTIVE' ? 'success' : 'neutral'}>
                      {entity.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                    </Badge>
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
