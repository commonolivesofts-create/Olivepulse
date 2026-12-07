import { useCallback } from 'react';
import { Link } from 'react-router';
import { FolderKanban, Gauge, ListChecks, ScrollText } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CodeChip, CountLink, SortTh, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { AuditChanges } from '../audit/AuditChanges.jsx';
import { AuditActor, AuditRecord } from '../audit/AuditParts.jsx';
import { fetchAuditActions } from '../audit/auditApi.js';
import { actionLabel, actionTone } from '../audit/auditFormat.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { OverdueBadge, TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { formatDue, formatMinutes, taskStatus } from '../tasks/taskLabels.js';
import { Definitions, PageSizeSelect, PersonCell, ReportFilters, ReportsHeader } from './ReportParts.jsx';
import {
  ARCHIVED_FILTERS,
  DUE_FILTERS,
  TASK_STATUS_FILTERS,
  WHEN_FILTERS,
  formatDuration,
  rateLabel,
  reportLink,
} from './reportLabels.js';
import { fetchReport } from './reportsApi.js';
import { useReportOptions, useReportParams } from './useReportParams.js';

const PRIORITY_FILTERS = [
  { value: '', label: 'All priorities' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
];

/** Loads one report page for the filters in the URL. */
function useReport(path) {
  const { params, queryKey, update, onSort } = useReportParams();
  const load = useCallback(
    (signal) => fetchReport(path, Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [path, queryKey],
  );
  return { params, update, onSort, ...useApiData(load) };
}

function ReportError({ error }) {
  if (!error) return null;
  return <Alert tone="error">{error.fieldErrors?.from ?? error.fieldErrors?.to ?? error.message}</Alert>;
}

function Paging({ meta, params, update }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pr-3">
      <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(page) => update({ page })} />
      <PageSizeSelect params={params} update={update} />
    </div>
  );
}

const projectChoices = (options, empty, extra = []) => [
  { value: '', label: empty },
  ...extra,
  ...(options?.projects ?? []).map((p) => ({
    value: String(p.id),
    label: `${p.projectCode} · ${p.name}${p.archived ? ' (archived)' : ''}`,
  })),
];

// ---------- Task performance (D-81) ----------

const TASK_DEFINITIONS = [
  {
    label: 'Which tasks',
    value:
      'Tasks you may see that were active in the period: created before it ended and not already closed before it began. Choose "All tasks, any time" to include older closed tasks.',
  },
  {
    label: 'Cycle time',
    value:
      'From the first time the task went to In progress until it was completed. "Unavailable" when it was never In progress — we do not guess a start.',
  },
  { label: 'In current status', value: 'How long an open task has been in its current status.' },
  {
    label: 'On time',
    value:
      'Completed during the period on or before its due time. Tasks without a due date are left out of the on-time rate.',
  },
  { label: 'Reopened', value: 'How many times the task was moved back from Completed.' },
];

const PATH_TASKS = '/tasks';

/** /reports/tasks — Task performance (spec 6.2). Also the drill-down for project and capacity numbers. */
export function TaskPerformancePage() {
  useDocumentTitle('Task performance');
  const options = useReportOptions();
  const { params, update, onSort, data, meta, error, loading } = useReport(PATH_TASKS);
  const sortProps = { sort: params.sort ?? 'taskNo', order: params.order ?? 'desc', onSort };

  return (
    <>
      <ReportsHeader />
      <ReportError error={error} />
      {loading && !data && <Spinner />}
      {data && !data.setup && (
        <Alert tone="info">Reports need the work calendar (its time zone): an Admin needs to set it up.</Alert>
      )}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel bodyClassName="">
            <ReportFilters path={PATH_TASKS} params={params} update={update} period={data.period}>
              <FilterSelect
                label="Project"
                value={params.projectId ?? ''}
                options={projectChoices(options, 'All projects', [{ value: 'none', label: 'No project' }])}
                onChange={(projectId) => update({ projectId })}
              />
              <FilterSelect
                label="Status"
                value={params.status ?? ''}
                options={TASK_STATUS_FILTERS}
                onChange={(status) => update({ status })}
              />
              <FilterSelect
                label="Priority"
                value={params.priority ?? ''}
                options={PRIORITY_FILTERS}
                onChange={(priority) => update({ priority })}
              />
              <FilterSelect
                label="Due"
                value={params.due ?? ''}
                options={DUE_FILTERS}
                onChange={(due) => update({ due })}
              />
              <FilterSelect
                label="Which tasks"
                value={params.when ?? 'period'}
                options={WHEN_FILTERS}
                onChange={(when) => update({ when: when === 'period' ? '' : when })}
              />
            </ReportFilters>
            <div className="p-3">
              <StatGrid
                columns={4}
                items={[
                  { label: 'Tasks', value: data.totals.tasks },
                  { label: 'Open', value: data.totals.open },
                  { label: 'Completed in period', value: data.totals.completedInPeriod },
                  { label: 'On time', value: rateLabel(data.totals.onTimeRate) },
                  { label: 'Median cycle time', value: formatDuration(data.totals.medianCycleMinutes) },
                  { label: 'Cycle time unavailable', value: data.totals.cycleUnavailable },
                  { label: 'Median time in status (open)', value: formatDuration(data.totals.medianAgingMinutes) },
                  { label: 'Times reopened', value: data.totals.reopens, tone: 'warning' },
                ]}
              />
            </div>
            {data.rows.length === 0 ? (
              <EmptyState icon={ListChecks} title="No tasks match">
                Try another period, or choose “All tasks, any time”.
              </EmptyState>
            ) : (
              <>
                <Table busy={loading} minWidth="min-w-240">
                  <TableHead>
                    <SortTh column="taskNo" firstOrder="desc" {...sortProps}>
                      Task
                    </SortTh>
                    <Th>Assignee</Th>
                    <Th>Assigned by</Th>
                    <SortTh column="status" {...sortProps}>
                      Status
                    </SortTh>
                    <SortTh column="priority" firstOrder="desc" {...sortProps}>
                      Priority
                    </SortTh>
                    <SortTh column="dueAt" {...sortProps}>
                      Due
                    </SortTh>
                    <Th>On time</Th>
                    <SortTh column="cycle" firstOrder="desc" {...sortProps}>
                      Cycle time
                    </SortTh>
                    <SortTh column="aging" firstOrder="desc" {...sortProps}>
                      In status
                    </SortTh>
                    <SortTh column="reopens" firstOrder="desc" {...sortProps}>
                      Reopened
                    </SortTh>
                  </TableHead>
                  <TableBody>
                    {data.rows.map((task) => (
                      <Tr key={task.id}>
                        <Td>
                          <Link
                            to={`/tasks/${task.id}`}
                            className="font-medium text-ink hover:text-primary hover:underline"
                          >
                            {task.title}
                          </Link>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption text-ink-muted">
                            <CodeChip>{task.taskNo}</CodeChip>
                            {task.project && <span>{task.project.projectCode}</span>}
                          </span>
                        </Td>
                        <Td className="whitespace-nowrap">{task.assignee.displayName}</Td>
                        {/* D-125: the approver of an approved task, otherwise its creator. */}
                        <Td className="whitespace-nowrap text-ink-muted">{task.assignedBy ?? '—'}</Td>
                        <Td>
                          <TaskStatusBadge status={task.status} />
                        </Td>
                        <Td>
                          <PriorityBadge value={task.priority} />
                        </Td>
                        <Td className="whitespace-nowrap">
                          {formatDue(task.dueAt)}
                          {task.overdue && (
                            <span className="ml-1.5">
                              <OverdueBadge />
                            </span>
                          )}
                        </Td>
                        <Td>
                          {task.onTime === null ? (
                            <span className="text-ink-muted">—</span>
                          ) : (
                            <Badge tone={task.onTime ? 'success' : 'warning'}>{task.onTime ? 'On time' : 'Late'}</Badge>
                          )}
                        </Td>
                        <Td className="whitespace-nowrap tabular-nums">
                          {task.cycleMinutes === null ? (
                            <span className="text-ink-muted">{task.status === 'COMPLETED' ? 'Unavailable' : '—'}</span>
                          ) : (
                            formatDuration(task.cycleMinutes)
                          )}
                        </Td>
                        <Td className="whitespace-nowrap tabular-nums">{formatDuration(task.agingMinutes)}</Td>
                        <Td className="tabular-nums">{task.reopens}</Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
                <Paging meta={meta} params={params} update={update} />
              </>
            )}
          </Panel>
          <Definitions items={TASK_DEFINITIONS} />
        </div>
      )}
    </>
  );
}

// ---------- Project progress (D-82) ----------

const PROJECT_DEFINITIONS = [
  { label: 'Completion', value: 'Completed tasks ÷ tasks that are not cancelled (spec 6.3).' },
  {
    label: 'Status mix, open, due risk',
    value: 'As they are now: overdue = open and past due; due soon = open and due in the next 7 days.',
  },
  {
    label: 'Remaining estimate',
    value:
      'The estimates of the open tasks added up. Open tasks without an estimate are counted separately — never as zero.',
  },
  { label: 'Completed in period', value: 'Tasks moved to Completed during the chosen period.' },
  { label: 'Whose tasks', value: 'Only tasks you may see are counted, so the numbers match the task lists they open.' },
];
const STATUS_ORDER = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'];
const PATH_PROJECTS = '/projects';

/** /reports/projects — Project progress (spec 6.2). */
export function ProjectProgressPage() {
  useDocumentTitle('Project progress');
  const options = useReportOptions();
  const { params, update, onSort, data, meta, error, loading } = useReport(PATH_PROJECTS);
  const sortProps = { sort: params.sort ?? 'name', order: params.order ?? 'asc', onSort };
  const people = [
    { value: '', label: 'Anyone' },
    ...(options?.people ?? []).map((p) => ({ value: String(p.id), label: p.displayName })),
  ];
  // Numbers open the tasks of the project in the task report, any time (they are counted as they are now).
  const tasks = (row, extra) =>
    reportLink('/reports/tasks', params, {
      managerId: '',
      employeeId: '',
      projectId: row.project.id,
      when: 'any',
      ...extra,
    });

  return (
    <>
      <ReportsHeader />
      <ReportError error={error} />
      {loading && !data && <Spinner />}
      {data && !data.setup && (
        <Alert tone="info">Reports need the work calendar (its time zone): an Admin needs to set it up.</Alert>
      )}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel bodyClassName="">
            <ReportFilters
              path={PATH_PROJECTS}
              params={params}
              update={update}
              period={data.period}
              peopleFilters={false}
            >
              <FilterSelect
                label="Project"
                value={params.projectId ?? ''}
                options={projectChoices(options, 'All projects')}
                onChange={(projectId) => update({ projectId })}
              />
              <FilterSelect
                label="Owner"
                value={params.ownerId ?? ''}
                options={people.map((p) =>
                  p.value ? { ...p, label: `Owner: ${p.label}` } : { ...p, label: 'Any owner' },
                )}
                onChange={(ownerId) => update({ ownerId })}
              />
              <FilterSelect
                label="Member"
                value={params.memberId ?? ''}
                options={people.map((p) =>
                  p.value ? { ...p, label: `Member: ${p.label}` } : { ...p, label: 'Any member' },
                )}
                onChange={(memberId) => update({ memberId })}
              />
              <FilterSelect
                label="Archived"
                value={params.archived ?? 'active'}
                options={ARCHIVED_FILTERS}
                onChange={(archived) => update({ archived: archived === 'active' ? '' : archived })}
              />
            </ReportFilters>
            <div className="p-3">
              <StatGrid
                columns={4}
                items={[
                  { label: 'Projects', value: data.totals.projects },
                  { label: 'Tasks (not cancelled)', value: data.totals.tasks },
                  { label: 'Completion', value: rateLabel(data.totals.completionPct) },
                  { label: 'Completed in period', value: data.totals.completedInPeriod },
                  { label: 'Open tasks', value: data.totals.open },
                  { label: 'Overdue', value: data.totals.overdue, tone: 'danger' },
                  { label: 'Due in 7 days', value: data.totals.dueSoon, tone: 'warning' },
                  { label: 'Remaining estimate', value: formatMinutes(data.totals.remainingMinutes) },
                ]}
              />
            </div>
            {data.rows.length === 0 ? (
              <EmptyState icon={FolderKanban} title="No projects match" />
            ) : (
              <>
                <Table busy={loading} minWidth="min-w-240">
                  <TableHead>
                    <SortTh column="name" {...sortProps}>
                      Project
                    </SortTh>
                    <SortTh column="completionPct" firstOrder="desc" {...sortProps}>
                      Completion
                    </SortTh>
                    <Th>Status mix</Th>
                    <SortTh column="open" firstOrder="desc" {...sortProps}>
                      Open
                    </SortTh>
                    <SortTh column="overdue" firstOrder="desc" {...sortProps}>
                      Overdue
                    </SortTh>
                    <SortTh column="dueSoon" firstOrder="desc" {...sortProps}>
                      Due in 7 days
                    </SortTh>
                    <SortTh column="remaining" firstOrder="desc" {...sortProps}>
                      Remaining estimate
                    </SortTh>
                    <SortTh column="completedInPeriod" firstOrder="desc" {...sortProps}>
                      Completed in period
                    </SortTh>
                  </TableHead>
                  <TableBody>
                    {data.rows.map((row) => (
                      <Tr key={row.project.id}>
                        <Td>
                          <Link
                            to={`/projects/${row.project.id}`}
                            className="font-medium text-ink hover:text-primary hover:underline"
                          >
                            {row.project.name}
                          </Link>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption text-ink-muted">
                            <CodeChip>{row.project.projectCode}</CodeChip>
                            <span>{row.project.owner.displayName}</span>
                            {row.project.archived && <Badge>Archived</Badge>}
                          </span>
                        </Td>
                        <Td className="tabular-nums whitespace-nowrap">
                          {rateLabel(row.completionPct)}
                          <span className="block text-caption text-ink-muted">
                            {row.completed} of {row.tasks}
                          </span>
                        </Td>
                        <Td className="text-caption text-ink-muted">
                          {STATUS_ORDER.filter((s) => row.statusMix[s] > 0)
                            .map((s) => `${taskStatus(s).label} ${row.statusMix[s]}`)
                            .join(' · ') || '—'}
                        </Td>
                        <Td>
                          <CountLink
                            value={row.open}
                            to={tasks(row, { status: 'open' })}
                            label={`${row.open} open tasks in ${row.project.name}`}
                          />
                        </Td>
                        <Td>
                          <CountLink
                            value={row.overdue}
                            to={tasks(row, { due: 'overdue' })}
                            tone="danger"
                            label={`${row.overdue} overdue tasks in ${row.project.name}`}
                          />
                        </Td>
                        <Td>
                          <CountLink
                            value={row.dueSoon}
                            to={tasks(row, { due: 'next7' })}
                            tone="warning"
                            label={`${row.dueSoon} tasks due soon in ${row.project.name}`}
                          />
                        </Td>
                        <Td className="whitespace-nowrap">
                          {formatMinutes(row.remainingMinutes)}
                          {row.unestimated > 0 && (
                            <span className="block text-caption text-ink-muted">
                              <CountLink
                                value={row.unestimated}
                                to={tasks(row, { status: 'open', estimate: 'none' })}
                                label={`${row.unestimated} open tasks without an estimate`}
                              />{' '}
                              without estimate
                            </span>
                          )}
                        </Td>
                        <Td className="tabular-nums">{row.completedInPeriod}</Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
                <Paging meta={meta} params={params} update={update} />
              </>
            )}
          </Panel>
          <Definitions items={PROJECT_DEFINITIONS} />
        </div>
      )}
    </>
  );
}

// ---------- Team capacity signal (D-83) ----------

const CAPACITY_DEFINITIONS = [
  {
    label: 'Open, blocked, overdue, due soon',
    value: 'Tasks assigned to the person now. Due soon = in the next 7 days.',
  },
  {
    label: 'Estimated open work',
    value: 'The estimates of their open tasks added up; tasks without an estimate are counted separately.',
  },
  { label: 'Share', value: 'Their part of all open tasks in this report.' },
  { label: 'Assigned in period', value: 'Tasks given to them during the chosen period.' },
  {
    label: 'A signal, not a score',
    value:
      'These numbers help spot overload or idle time. They do not rate anyone, and estimates are often missing or rough.',
  },
];
const PATH_CAPACITY = '/team-capacity';

/** /reports/team-capacity — Team capacity signal (spec 6.2). */
export function TeamCapacityPage() {
  useDocumentTitle('Team capacity');
  const { params, update, onSort, data, meta, error, loading } = useReport(PATH_CAPACITY);
  const sortProps = { sort: params.sort ?? 'name', order: params.order ?? 'asc', onSort };
  const tasks = (row, extra) =>
    reportLink('/reports/tasks', params, { managerId: '', employeeId: row.employee.id, when: 'any', ...extra });

  return (
    <>
      <ReportsHeader />
      <ReportError error={error} />
      {loading && !data && <Spinner />}
      {data && !data.setup && (
        <Alert tone="info">Reports need the work calendar (its time zone): an Admin needs to set it up.</Alert>
      )}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel bodyClassName="">
            <ReportFilters path={PATH_CAPACITY} params={params} update={update} period={data.period} />
            <div className="p-3">
              <StatGrid
                columns={4}
                items={[
                  { label: 'People', value: data.totals.people },
                  { label: 'Open tasks', value: data.totals.open },
                  { label: 'Blocked', value: data.totals.blocked, tone: 'danger' },
                  { label: 'Overdue', value: data.totals.overdue, tone: 'danger' },
                  { label: 'Due in 7 days', value: data.totals.dueSoon, tone: 'warning' },
                  { label: 'Estimated open work', value: formatMinutes(data.totals.estimatedMinutes) },
                  { label: 'Open tasks without estimate', value: data.totals.unestimated },
                  { label: 'Assigned in period', value: data.totals.assignedInPeriod },
                ]}
              />
            </div>
            {data.rows.length === 0 ? (
              <EmptyState icon={Gauge} title="Nobody to show" />
            ) : (
              <>
                <Table busy={loading} minWidth="min-w-240">
                  <TableHead>
                    <SortTh column="name" {...sortProps}>
                      Person
                    </SortTh>
                    <SortTh column="open" firstOrder="desc" {...sortProps}>
                      Open
                    </SortTh>
                    <SortTh column="blocked" firstOrder="desc" {...sortProps}>
                      Blocked
                    </SortTh>
                    <SortTh column="overdue" firstOrder="desc" {...sortProps}>
                      Overdue
                    </SortTh>
                    <SortTh column="dueSoon" firstOrder="desc" {...sortProps}>
                      Due in 7 days
                    </SortTh>
                    <SortTh column="estimated" firstOrder="desc" {...sortProps}>
                      Estimated open work
                    </SortTh>
                    <SortTh column="share" firstOrder="desc" {...sortProps}>
                      Share
                    </SortTh>
                    <SortTh column="assigned" firstOrder="desc" {...sortProps}>
                      Assigned in period
                    </SortTh>
                  </TableHead>
                  <TableBody>
                    {data.rows.map((row) => {
                      const name = row.employee.displayName;
                      return (
                        <Tr key={row.employee.id}>
                          <Td>
                            <PersonCell employee={row.employee} />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.open}
                              to={tasks(row, { status: 'open' })}
                              label={`${row.open} open tasks of ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.blocked}
                              to={tasks(row, { status: 'BLOCKED' })}
                              tone="danger"
                              label={`${row.blocked} blocked tasks of ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.overdue}
                              to={tasks(row, { due: 'overdue' })}
                              tone="danger"
                              label={`${row.overdue} overdue tasks of ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.dueSoon}
                              to={tasks(row, { due: 'next7' })}
                              tone="warning"
                              label={`${row.dueSoon} tasks of ${name} due soon`}
                            />
                          </Td>
                          <Td className="whitespace-nowrap">
                            {formatMinutes(row.estimatedMinutes)}
                            {row.unestimated > 0 && (
                              <span className="block text-caption text-ink-muted">
                                <CountLink
                                  value={row.unestimated}
                                  to={tasks(row, { status: 'open', estimate: 'none' })}
                                  label={`${row.unestimated} open tasks of ${name} without an estimate`}
                                />{' '}
                                without estimate
                              </span>
                            )}
                          </Td>
                          <Td className="tabular-nums">{rateLabel(row.share)}</Td>
                          <Td>
                            <CountLink
                              value={row.assignedInPeriod}
                              to={reportLink(`/reports/employees/${row.employee.id}/tasks`, params, {
                                managerId: '',
                                employeeId: '',
                                kind: 'assigned',
                              })}
                              label={`${row.assignedInPeriod} tasks assigned to ${name} in the period`}
                            />
                          </Td>
                        </Tr>
                      );
                    })}
                  </TableBody>
                </Table>
                <Paging meta={meta} params={params} update={update} />
              </>
            )}
          </Panel>
          <Definitions items={CAPACITY_DEFINITIONS} />
        </div>
      )}
    </>
  );
}

// ---------- Activity / audit (D-84) ----------

const loadActions = (signal) => fetchAuditActions(signal);
const PATH_ACTIVITY = '/activity';

/** /reports/activity — the audit log as a report: period, people, event type, CSV (Admin only). */
export function ActivityReportPage() {
  useDocumentTitle('Activity');
  const options = useReportOptions();
  const { data: actions } = useApiData(loadActions);
  const { params, update, data, meta, error, loading } = useReport(PATH_ACTIVITY);
  const people = (options?.people ?? []).map((p) => ({ value: String(p.id), label: p.displayName }));

  return (
    <>
      <ReportsHeader />
      <ReportError error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <Panel
          bodyClassName=""
          title="Activity"
          description={meta ? `${meta.total} ${meta.total === 1 ? 'event' : 'events'}, newest first` : undefined}
        >
          <ReportFilters
            path={PATH_ACTIVITY}
            params={params}
            update={update}
            period={data.period}
            peopleFilters={false}
          >
            <FilterSelect
              label="About"
              value={params.employeeId ?? ''}
              options={[
                { value: '', label: 'About anyone' },
                ...people.map((p) => ({ ...p, label: `About ${p.label}` })),
              ]}
              onChange={(employeeId) => update({ employeeId })}
            />
            <FilterSelect
              label="Done by"
              value={params.actorEmployeeId ?? ''}
              options={[
                { value: '', label: 'Done by anyone' },
                ...people.map((p) => ({ ...p, label: `By ${p.label}` })),
              ]}
              onChange={(actorEmployeeId) => update({ actorEmployeeId })}
            />
            <FilterSelect
              label="Project"
              value={params.projectId ?? ''}
              options={projectChoices(options, 'Any project record')}
              onChange={(projectId) => update({ projectId, taskId: '' })}
            />
            <FilterSelect
              label="Event"
              value={params.action ?? ''}
              options={[
                { value: '', label: 'All events' },
                ...(actions ?? []).map((a) => ({ value: a, label: actionLabel(a) })),
              ]}
              onChange={(action) => update({ action })}
            />
          </ReportFilters>
          {params.taskId && (
            <p className="border-b border-line px-3 py-2 text-small text-ink-muted">
              Showing one task&apos;s events only.{' '}
              <TextButton onClick={() => update({ taskId: '' })}>Show all</TextButton>
            </p>
          )}
          {data.rows.length === 0 ? (
            <EmptyState icon={ScrollText} title="No events in this period" />
          ) : (
            <>
              <Table busy={loading} minWidth="min-w-240">
                <TableHead>
                  <Th>When</Th>
                  <Th>Who</Th>
                  <Th>What</Th>
                  <Th>Record</Th>
                  <Th>Details</Th>
                </TableHead>
                <TableBody>
                  {data.rows.map((entry) => (
                    <Tr key={entry.id}>
                      <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(entry.createdAt)}</Td>
                      <Td>
                        <AuditActor actor={entry.actor} />
                      </Td>
                      <Td>
                        <Badge tone={actionTone(entry.action)}>{actionLabel(entry.action)}</Badge>
                      </Td>
                      <Td>
                        <AuditRecord resource={entry.resource} />
                      </Td>
                      <Td className="max-w-80">
                        <AuditChanges entry={entry} />
                      </Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
              <Paging meta={meta} params={params} update={update} />
            </>
          )}
        </Panel>
      )}
    </>
  );
}
