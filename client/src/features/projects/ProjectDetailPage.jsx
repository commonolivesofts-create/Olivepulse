import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  Archive,
  ArchiveRestore,
  FileText,
  FolderPlus,
  FolderTree,
  Info,
  ListPlus,
  Pencil,
  UserMinus,
  UserPlus,
  Users,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { countLabel, formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { PriorityBadge, ProjectStatusBadge } from './ProjectBadges.jsx';
import { AddMemberDialog } from './ProjectMemberDialogs.jsx';
import { ProjectRecentUpdates, ProjectTaskSummary } from './ProjectTaskPanels.jsx';
import { MEMBER_ROLES, memberRoleLabel } from './projectLabels.js';
import {
  archiveProject,
  changeProjectMemberRole,
  fetchProject,
  removeProjectMember,
  restoreProject,
} from './projectsApi.js';

/** Remounts for each project so messages never carry over. */
export function ProjectDetailPage() {
  const { id } = useParams();
  return <ProjectDetail key={id} id={id} />;
}

function ProjectDetail({ id }) {
  const location = useLocation();
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchProject(id, signal), [id]);
  const loadHistory = useCallback(
    (signal) => fetchAudit({ resourceType: 'project', resourceId: id, limit: LATEST }, signal),
    [id],
  );
  const { data: project, error, loading, setData } = useApiData(load);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(null);
  // Bumped after every change so the History panel reloads.
  const [historyVersion, setHistoryVersion] = useState(0);
  useDocumentTitle(project?.name ?? 'Project');

  if (loading && !project) return <Spinner />;
  if (error) {
    return (
      <>
        <BackLink to="/projects">Projects</BackLink>
        {/* A page heading also when the record cannot be shown (WCAG 2.4.6, 5D-2). */}
        <PageHeader title={error.status === 404 ? 'Project not found' : 'Could not load the project'} />
        <Alert tone="error">
          {error.status === 404 ? 'This project does not exist or is not one you can see.' : error.message}
        </Alert>
      </>
    );
  }

  const done = (data, message) => {
    setData(data);
    setDialog(null);
    setFlash({ tone: 'success', message });
    setHistoryVersion((v) => v + 1);
  };
  const act = async (key, action) => {
    setBusy(key);
    setFlash(null);
    try {
      const { data, message } = await action();
      done(data, message);
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    } finally {
      setBusy(null);
    }
  };

  const { can } = project;

  return (
    <>
      <BackLink to={project.parent ? `/projects/${project.parent.id}` : '/projects'}>
        {project.parent ? project.parent.name : 'Projects'}
      </BackLink>
      <PageHeader
        title={project.name}
        description={`${project.projectCode}${project.parent ? ` · Sub-project of ${project.parent.projectCode}` : ''} · Owner: ${project.owner?.displayName ?? '—'}`}
        actions={
          <>
            {hasPermission('tasks.create') && !project.archived && (
              <LinkButton to={`/tasks/new?projectId=${project.id}`} variant="ink" icon={ListPlus}>
                New task
              </LinkButton>
            )}
            {can.createSubProject && (
              <LinkButton to={`/projects/${project.id}/sub-projects/new`} icon={FolderPlus}>
                New sub-project
              </LinkButton>
            )}
            {can.update && (
              <LinkButton to={`/projects/${project.id}/edit`} icon={Pencil}>
                Edit
              </LinkButton>
            )}
            {can.archive && (
              <Button
                variant="secondary"
                icon={project.archived ? ArchiveRestore : Archive}
                onClick={() =>
                  project.archived ? act('archive', () => restoreProject(project.id)) : setDialog('archive')
                }
                loading={busy === 'archive'}
              >
                {project.archived ? 'Restore' : 'Archive'}
              </Button>
            )}
          </>
        }
      />

      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      {project.archived && (
        <Alert tone="info" className="mb-4" title="Archived project">
          Archived on {formatDateTime(project.archivedAt)}. It is read-only until it is restored.
          {project.parent?.archived && ' Restore its parent project first.'}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Details" icon={Info}>
          <DetailList
            items={[
              { label: 'Status', value: <ProjectStatusBadge status={project.status} /> },
              { label: 'Priority', value: <PriorityBadge value={project.priority} /> },
              {
                label: 'Owner',
                value: project.owner ? (
                  <span className="flex items-center gap-2">
                    <Avatar name={project.owner.displayName} />
                    {hasPermission('employees.view') ? (
                      <Link to={`/employees/${project.owner.id}`} className="text-primary hover:underline">
                        {project.owner.displayName}
                      </Link>
                    ) : (
                      project.owner.displayName
                    )}
                  </span>
                ) : (
                  '—'
                ),
              },
              ...(project.parent
                ? [
                    {
                      label: 'Parent project',
                      value: (
                        <Link to={`/projects/${project.parent.id}`} className="text-primary hover:underline">
                          {project.parent.projectCode} · {project.parent.name}
                        </Link>
                      ),
                    },
                  ]
                : []),
              { label: 'Planned start', value: formatDate(project.plannedStartOn) },
              { label: 'Due', value: formatDate(project.dueOn) },
              { label: 'Created', value: formatDateTime(project.createdAt) },
            ]}
          />
        </Panel>

        <Panel title="Description" icon={FileText}>
          {project.description ? (
            <p className="whitespace-pre-line text-ink">{project.description}</p>
          ) : (
            <p className="text-ink-muted">No description yet.</p>
          )}
        </Panel>

        {hasPermission('tasks.view') && (
          <>
            <ProjectTaskSummary projectId={project.id} />
            <ProjectRecentUpdates projectId={project.id} />
          </>
        )}

        <Panel
          title="Members"
          description={countLabel(project.members.length, 'person', 'people')}
          icon={Users}
          className="lg:col-span-2"
          actions={
            can.manageMembers && (
              <Button variant="secondary" icon={UserPlus} onClick={() => setDialog('add')}>
                Add member
              </Button>
            )
          }
        >
          <ul className="divide-y divide-line">
            {project.members.map((member) => (
              <li key={member.employeeId} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <Avatar name={member.displayName} muted={member.status === 'INACTIVE'} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {member.displayName}
                    {member.isOwner && <Badge tone="primary">Owner</Badge>}
                    {member.status === 'INACTIVE' && <Badge>Inactive</Badge>}
                  </p>
                  <p className="text-small text-ink-muted">{member.jobTitle || member.employeeCode}</p>
                </div>
                {can.manageMembers && !member.isOwner && (member.memberRole !== 'LEAD' || can.makeLead) ? (
                  <>
                    {/* Only Admins (and a parent project's Leads) make or unmake Leads (D-94). */}
                    {can.makeLead ? (
                      <FilterSelect
                        label={`Role of ${member.displayName}`}
                        value={member.memberRole}
                        options={MEMBER_ROLES}
                        onChange={(memberRole) =>
                          act(`role-${member.employeeId}`, () =>
                            changeProjectMemberRole(project.id, member.employeeId, memberRole),
                          )
                        }
                      />
                    ) : (
                      <Badge>{memberRoleLabel(member.memberRole)}</Badge>
                    )}
                    <Button
                      variant="ghost"
                      icon={UserMinus}
                      iconOnly
                      label={`Remove ${member.displayName}`}
                      loading={busy === `remove-${member.employeeId}`}
                      onClick={() =>
                        act(`remove-${member.employeeId}`, () => removeProjectMember(project.id, member.employeeId))
                      }
                    />
                  </>
                ) : (
                  <Badge tone={member.memberRole === 'LEAD' ? 'info' : 'neutral'}>
                    {memberRoleLabel(member.memberRole)}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </Panel>

        {!project.parent && (project.subProjects.length > 0 || can.createSubProject) && (
          <SubProjects project={project} className="lg:col-span-2" />
        )}

        {hasPermission('audit.view') && (
          <RecordHistory
            key={historyVersion}
            load={loadHistory}
            fullHistoryTo={`/admin/audit?resourceType=project&resourceId=${project.id}`}
            className="lg:col-span-2"
          />
        )}
      </div>

      {dialog === 'add' && <AddMemberDialog project={project} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog === 'archive' && (
        <Dialog
          open
          onClose={() => setDialog(null)}
          title={`Archive ${project.name}?`}
          description="The project becomes read-only and is hidden from the default list. You can restore it later. Nothing is deleted."
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                icon={Archive}
                loading={busy === 'archive'}
                onClick={() => act('archive', () => archiveProject(project.id))}
              >
                Archive
              </Button>
            </>
          }
        >
          <p className="text-ink-muted">Members keep their access to view it.</p>
        </Dialog>
      )}
    </>
  );
}

/** The sub-projects the viewer may see (D-98 … D-100). */
function SubProjects({ project, className }) {
  const { subProjects, can } = project;
  return (
    <Panel
      title="Sub-projects"
      description={countLabel(subProjects.length, 'sub-project', 'sub-projects')}
      icon={FolderTree}
      className={className}
      actions={
        can.createSubProject && (
          <LinkButton to={`/projects/${project.id}/sub-projects/new`} icon={FolderPlus}>
            New sub-project
          </LinkButton>
        )
      }
    >
      {subProjects.length === 0 ? (
        <p className="text-ink-muted">
          No sub-projects yet. A sub-project is a smaller part of this project with its own Leads and tasks.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {subProjects.map((sub) => (
            <li key={sub.id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <Tag>{sub.projectCode}</Tag>
              <Link to={`/projects/${sub.id}`} className="min-w-0 flex-1 font-medium text-primary hover:underline">
                {sub.name}
              </Link>
              <ProjectStatusBadge status={sub.status} />
              {sub.archived && <Badge>Archived</Badge>}
              <span className="text-small text-ink-muted">
                {sub.dueOn ? `Due ${formatDate(sub.dueOn)} · ` : ''}
                {countLabel(sub.memberCount, 'member', 'members')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
