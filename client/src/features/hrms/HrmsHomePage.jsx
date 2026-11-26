import { useCallback } from 'react';
import { Building2, CalendarRange, Users } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntityDashboard } from './EntityDashboard.jsx';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchHrmsHome } from './hrmsApi.js';
import { entityTypeLabel } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

/** /hrms — the HRMS home for the active entity (spreadsheet rows 1, 4, 5). Real figures only. */
export function HrmsHomePage() {
  useDocumentTitle('HRMS');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error, loading } = useActiveEntity();

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="HRMS home"
        description="Your entity today: people, attendance, waiting requests, holidays and, for payroll users, the latest payroll."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {loading && !context && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {context && context.entities.length === 0 && (
        <Panel>
          <EmptyState
            icon={Building2}
            title="You are not assigned to an entity yet"
            action={
              hasPermission('entities.view') && (
                <LinkButton to="/hrms/entities" variant="primary">
                  Open entities
                </LinkButton>
              )
            }
          >
            An HR administrator assigns each employee to Olive English School, Olivesoft Software or both. Ask them to
            add you, then come back here.
          </EmptyState>
        </Panel>
      )}
      {entityId && <EntityHome key={entityId} entityId={entityId} />}
    </>
  );
}

function EntityHome({ entityId }) {
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchHrmsHome(entityId, signal), [entityId]);
  const { data: home, error, loading } = useApiData(load);

  if (loading && !home) return <Spinner />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!home) return null;
  const { entity, summary, myAssignments } = home;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title={entity.name} description="Active entity" icon={Building2}>
        <DetailList
          items={[
            { label: 'Code', value: <Badge>{entity.code}</Badge> },
            { label: 'Type', value: entityTypeLabel(entity.entityType) },
            { label: 'Time zone', value: entity.timezone.replaceAll('_', ' ') },
            { label: 'Today there', value: formatDate(home.date) },
          ]}
        />
      </Panel>

      {hasPermission('attendance.view_team') && <EntityDashboard entityId={entityId} />}

      {summary && (
        <Panel title="People in this entity" description="Today, active employees only" icon={Users}>
          <StatGrid
            columns={3}
            items={[
              { label: 'Assigned', value: summary.assignedEmployees },
              { label: 'With HRMS access', value: summary.withHrmsAccess },
              { label: 'Not in any entity', value: summary.unassignedEmployees, tone: 'warning' },
            ]}
          />
          <p className="mt-3 text-small text-ink-muted">
            Assign people and turn HRMS on for them on each employee&apos;s page (Employees → a person → HRMS).
          </p>
        </Panel>
      )}

      <Panel title="My assignments here" icon={CalendarRange} className={summary ? 'lg:col-span-2' : ''}>
        {myAssignments.length === 0 ? (
          <p className="text-ink-muted">You are not assigned to this entity; you see it as a group administrator.</p>
        ) : (
          <ul className="divide-y divide-line">
            {myAssignments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 first:pt-0 last:pb-0">
                <span className="font-mono text-small text-ink tabular-nums">
                  {formatDate(a.effectiveFrom)} – {a.effectiveTo ? formatDate(a.effectiveTo) : 'open'}
                </span>
                {a.isPrimary && <Badge tone="primary">Primary</Badge>}
                <Badge tone={a.current ? 'success' : 'neutral'}>{a.current ? 'Current' : 'Ended'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
