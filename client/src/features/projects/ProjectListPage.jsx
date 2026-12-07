import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FolderKanban, FolderPlus } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { countLabel, formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { PriorityBadge, ProjectStatusBadge } from './ProjectBadges.jsx';
import { PROJECT_STATUSES, memberRoleLabel } from './projectLabels.js';
import { listProjects } from './projectsApi.js';

const PAGE_SIZE = 20;
const ARCHIVE_OPTIONS = [
  { value: 'active', label: 'Current projects' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'Current and archived' },
];
const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...PROJECT_STATUSES];
const MINE_OPTIONS = [
  { value: '', label: 'All I can see' },
  { value: 'true', label: 'Only mine' },
];

/** Projects the viewer may see (decision D-27). Filters live in the URL. */
export function ProjectListPage() {
  useDocumentTitle('Projects');
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();

  const load = useCallback(
    (signal) => listProjects({ ...Object.fromEntries(new URLSearchParams(queryKey)), limit: PAGE_SIZE }, signal),
    [queryKey],
  );
  const { data: rows, meta, error, loading } = useApiData(load);

  const update = useCallback(
    (changes) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '' || value == null) next.delete(key);
          else next.set(key, String(value));
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      }),
    [setSearchParams],
  );
  const onSearch = useCallback((q) => update({ q }), [update]);
  const filtered = ['q', 'status', 'archived', 'mine'].some((key) => searchParams.get(key));

  return (
    <>
      <PageHeader
        title="Projects"
        description="Projects you own or take part in, and those of your team."
        actions={
          hasPermission('projects.create') && (
            <LinkButton to="/projects/new" variant="ink" icon={FolderPlus}>
              New project
            </LinkButton>
          )
        }
      />

      <Panel bodyClassName="">
        <FilterBar>
          <SearchInput value={searchParams.get('q') ?? ''} onChange={onSearch} placeholder="Search name or code…" />
          <FilterSelect
            label="Status"
            value={searchParams.get('status') ?? ''}
            options={STATUS_OPTIONS}
            onChange={(status) => update({ status })}
          />
          <FilterSelect
            label="Archived"
            value={searchParams.get('archived') ?? 'active'}
            options={ARCHIVE_OPTIONS}
            onChange={(archived) => update({ archived: archived === 'active' ? '' : archived })}
          />
          <FilterSelect
            label="Whose projects"
            value={searchParams.get('mine') ?? ''}
            options={MINE_OPTIONS}
            onChange={(mine) => update({ mine })}
          />
        </FilterBar>

        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows && rows.length === 0 && (
          <EmptyState icon={FolderKanban} title="No projects found">
            {filtered
              ? 'Try a different search or filter.'
              : 'Projects appear here when you or your team are added to one.'}
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <>
            <Table stack busy={loading}>
              <TableHead>
                <Th>Project</Th>
                <Th>Owner</Th>
                <Th>Status</Th>
                <Th>Priority</Th>
                <Th>Due</Th>
                <Th>Members</Th>
              </TableHead>
              <TableBody>
                {rows.map((project) => (
                  <Tr key={project.id}>
                    <Td>
                      <Link
                        to={`/projects/${project.id}`}
                        className="font-medium text-ink hover:text-primary hover:underline"
                      >
                        {project.name}
                      </Link>
                      <span className="mt-0.5 flex items-center gap-2 text-caption text-ink-muted">
                        <CodeChip>{project.projectCode}</CodeChip>
                        {project.myRole && <span>You: {memberRoleLabel(project.myRole)}</span>}
                        {project.parent && <span>Part of {project.parent.projectCode}</span>}
                        {project.subProjectCount > 0 && (
                          <span>{countLabel(project.subProjectCount, 'sub-project', 'sub-projects')}</span>
                        )}
                      </span>
                    </Td>
                    <Td>
                      <span className="flex items-center gap-2">
                        <Avatar name={project.owner?.displayName} />
                        <span className="text-ink">{project.owner?.displayName ?? '—'}</span>
                      </span>
                    </Td>
                    <Td>
                      <ProjectStatusBadge status={project.status} archived={project.archived} />
                    </Td>
                    <Td>
                      <PriorityBadge value={project.priority} />
                    </Td>
                    <Td className="whitespace-nowrap text-ink-muted">{formatDate(project.dueOn)}</Td>
                    <Td className="text-ink-muted tabular-nums">{project.memberCount}</Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
            <div className="border-t border-line">
              <Pagination
                page={meta.page}
                limit={meta.limit}
                total={meta.total}
                onPageChange={(page) => update({ page })}
              />
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
