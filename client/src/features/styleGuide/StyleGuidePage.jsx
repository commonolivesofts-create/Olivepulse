/**
 * Admin-only style guide (/style-guide): the OlivePulse design system rendered with the real shared
 * components from components/ui. Future screens should be built from these parts and match this page.
 * Written reference: docs/architecture/design-system.md.
 */
import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Component,
  Inbox,
  LayoutPanelTop,
  LockKeyhole,
  Mail,
  Palette,
  Paperclip,
  Pencil,
  Plus,
  Save,
  Shapes,
  SquareMousePointer,
  Table2,
  Timer,
  Trash2,
  Type,
  Users,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { AttachmentsEditor } from '../../components/ui/Attachments.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Illustration } from '../../components/ui/Illustration.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { PersonList } from '../../components/ui/PersonList.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import {
  CodeChip,
  CountLink,
  SortTh,
  Table,
  TableBody,
  TableGroupRow,
  TableHead,
  Td,
  Th,
  Tr,
} from '../../components/ui/Table.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { PriorityBadge, ProjectStatusBadge } from '../projects/ProjectBadges.jsx';
import { OverdueBadge, TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { TaskLayoutSwitch } from '../tasks/TaskCards.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { TrendBars } from '../../components/ui/TrendBars.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { Board, BoardCard, BoardColumn } from '../../components/ui/Board.jsx';
import { InboxItem, InboxList } from '../../components/ui/InboxList.jsx';
import { ConfirmPasswordDialog } from '../auth/ConfirmPasswordDialog.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { EmployeeStatusBadge, RoleBadge } from '../employees/EmployeeBadges.jsx';
import { ReportingPolicyField } from '../employees/ReportingPolicyField.jsx';
import { listEmployees } from '../employees/employeesApi.js';
import { EvidenceLine } from '../../components/ui/EvidenceLine.jsx';
import { FilterPill } from '../../components/ui/FilterPill.jsx';
import { PulseStrip } from '../../components/ui/PulseStrip.jsx';
import { ColumnChooser, DensityToggle } from '../../components/ui/TableTools.jsx';
import { useColumnVisibility } from '../../components/ui/columnVisibility.js';

// The column chooser example (Grove parts).
const EXAMPLE_COLUMNS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'department', label: 'Department' },
  { key: 'location', label: 'Location' },
  { key: 'manager', label: 'Manager', hidden: true },
];

// Pulse strip examples (times in minutes after midnight).
const PULSE_EXAMPLES = [
  ['On time, still in', { shiftStart: 540, shiftEnd: 1080, inAt: 542, now: 930 }],
  ['Late', { shiftStart: 540, shiftEnd: 1080, inAt: 587, now: 930, late: true }],
  ['Missing punch', { shiftStart: 480, shiftEnd: 1020, inAt: 478, outAt: 1030, missingPunch: true }],
  ['Not in yet', { shiftStart: 840, shiftEnd: 1380 }],
];

// Token names only; the values are read from the live CSS for the theme on screen, so this page always matches
// styles/index.css. Switch the theme with the sun/moon button to see the other set.
const COLOR_GROUPS = [
  ['Workspace accent (text) and highlight', ['primary', 'primary-hover', 'primary-press', 'primary-soft', 'accent']],
  ['Workspace accent (fill) and gradient', ['fill', 'fill-hover', 'fill-press', 'on-fill', 'grad-from', 'grad-to']],
  ['Text and secondary data', ['ink', 'ink-muted', 'ink-faint', 'teal', 'teal-soft']],
  ['Surfaces', ['app', 'surface', 'surface-alt', 'raised', 'line', 'line-strong', 'field']],
  ['Dark band', ['rail', 'on-rail', 'on-rail-muted', 'pulse']],
  ['Overlays', ['scrim', 'paper']],
  ['Status', ['success', 'success-text', 'success-soft', 'success-line', 'warning', 'warning-text', 'warning-soft']],
  ['Status (cont.)', ['warning-line', 'danger', 'danger-text', 'danger-soft', 'danger-line', 'on-danger']],
  ['Status (neutral, info)', ['neutral-text', 'neutral-soft', 'neutral-line', 'info', 'info-soft', 'info-line']],
];

// The type scale (styles/index.css, Stage 5F): token, where it is used, the classes a screen writes, a sample.
const TYPE_SCALE = [
  ['text-title', 'Page title · 21', 'font-heading text-title font-extrabold', 'Team tasks'],
  ['text-headline', 'Sign-in, day · 20', 'font-heading text-headline font-semibold', 'Friday, 16 October'],
  ['text-figure', 'Numbers · 22', 'font-heading text-figure font-semibold tabular-nums', '1,284'],
  ['text-heading', 'Panel, dialog · 16', 'font-heading text-heading font-semibold', 'Role and reporting'],
  ['text-body', 'Body · 14', 'text-body', 'The quick brown fox reports on time.'],
  ['text-small', 'Labels, hints · 13', 'text-small text-ink-muted', 'Suggested automatically.'],
  ['text-caption', 'Badges, meta · 12', 'text-caption text-ink-muted', 'Updated 5 minutes ago'],
  [
    'text-overline',
    'Table header · 11',
    'text-overline font-semibold tracking-wider text-ink-muted uppercase',
    'Assignee',
  ],
];

const STATES = [
  ['Normal', undefined],
  ['Hover', 'hover'],
  ['Pressed', 'pressed'],
  ['Keyboard focus', 'focus'],
];

// Real people from the database, so the table shows real data.
const loadRows = (signal) => listEmployees({ limit: 3, status: 'ALL' }, signal);

function tokenValue(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
}

/** Example people and files for the person picker and the file list (this page only). */
const PICKER_GROUPS = [
  {
    label: 'Team members',
    options: [
      { value: '1', label: 'Test Manager (you)', description: 'Engineering Manager' },
      { value: '2', label: 'Test Person 1', description: 'Frontend Developer' },
    ],
  },
  {
    label: 'All employees',
    options: Array.from({ length: 8 }, (_, i) => ({
      value: String(10 + i),
      label: `Test Person ${i + 2}`,
      description: 'Designer',
    })),
  },
];
const EXAMPLE_FILES = [
  {
    id: 1,
    name: 'pricing-brief.pdf',
    byteSize: 248000,
    mimeType: 'application/pdf',
    uploadedBy: 'Test Manager',
    canRemove: true,
  },
  {
    id: 2,
    name: 'screen.png',
    byteSize: 1900000,
    mimeType: 'image/png',
    uploadedBy: 'Test Person 1',
    canRemove: false,
  },
];

export function StyleGuidePage() {
  useDocumentTitle('Style guide');
  const { data: rows } = useApiData(loadRows);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [policy, setPolicy] = useState('INHERIT');
  const [checked, setChecked] = useState(true);
  const [picked, setPicked] = useState('');
  const [pickedMany, setPickedMany] = useState(['2']);
  const [layout, setLayout] = useState('cards');
  const [reauthOpen, setReauthOpen] = useState(false);
  const [nameOrder, setNameOrder] = useState('asc');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pills, setPills] = useState([
    ['Status', 'Active'],
    ['Department', 'Engineering'],
  ]);
  const exampleColumns = useColumnVisibility('style-guide', EXAMPLE_COLUMNS);
  const sortedRows = rows
    ? [...rows].sort((a, b) => a.displayName.localeCompare(b.displayName) * (nameOrder === 'asc' ? 1 : -1))
    : rows;

  return (
    <>
      <PageHeader
        eyebrow="Admin · Design system"
        title="Style guide"
        scope="Stage 20 · Olive Pulse v2"
        description="The OlivePulse design system, drawn with the real shared components. Build new screens from these parts."
      />

      <div className="flex flex-col gap-4">
        <Panel title="Colours" description="Tokens from styles/index.css" icon={Palette}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {COLOR_GROUPS.map(([group, names]) => (
              <div key={group}>
                <h3 className="mb-2 text-small font-semibold text-ink">{group}</h3>
                <ul className="flex flex-col gap-1.5">
                  {names.map((name) => (
                    <li key={name} className="flex items-center gap-2 text-small">
                      <span
                        className="size-6 shrink-0 rounded-md border border-line-strong"
                        style={{ background: `var(--color-${name})` }}
                      />
                      <span className="font-medium">{name}</span>
                      <span className="ml-auto text-ink-muted tabular-nums">{tokenValue(name)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-4 text-small text-ink-muted">
            Use <code>*-text</code> for small status text on <code>*-soft</code> backgrounds (WCAG AA). The base status
            colours are for icons, borders and dots. The workspace accent is lime in Attendance &amp; HR and violet in
            Task Operations: accent text is always <code>primary</code>; anything on the accent <code>fill</code> uses
            the dark <code>on-fill</code>. Switch dark / light with the sun/moon button to check both sets.
          </p>
        </Panel>

        <Panel title="Type, icons and shape" icon={Type}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <dl className="flex flex-col gap-2.5">
              {TYPE_SCALE.map(([token, use, className, sample]) => (
                <div key={token} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3">
                  <dt className="text-caption text-ink-muted">
                    <code>{token}</code>
                    <span className="block">{use}</span>
                  </dt>
                  <dd className={`min-w-0 ${className}`}>{sample}</dd>
                </div>
              ))}
            </dl>
            <div>
              <p className="mb-2 text-small text-ink-muted">
                Fonts: <span className="font-heading font-bold">Bricolage Grotesque</span> (headings, big numbers) ·
                Geist (text) · <span className="font-mono">Geist Mono</span> (codes, times, labels)
              </p>
              <p className="mb-2 text-small text-ink-muted">
                Icons: Material Symbols Rounded — <code>{'<Icon name="fingerprint" />'}</code>, or an <code>icon</code>{' '}
                prop with the symbol name
              </p>
              <ul className="flex flex-wrap gap-3 text-small">
                {['fingerprint', 'view_kanban', 'event', 'group', 'monitoring', 'notifications', 'settings'].map(
                  (name) => (
                    <li key={name} className="flex flex-col items-center gap-1">
                      <span className="flex size-[30px] items-center justify-center rounded-[9px] bg-surface-alt text-primary">
                        <Icon name={name} size={18} />
                      </span>
                      <span className="font-mono text-[10.5px] text-ink-faint">{name}</span>
                    </li>
                  ),
                )}
              </ul>
            </div>
            <div className="flex flex-col gap-3 text-small">
              <p className="text-ink-muted">
                Shape: controls 10 (34px high) · small cards 12–14 · cards 20 · dialogs 22 · badges and initials are
                round
              </p>
              <div className="flex items-center gap-2">
                <span className="size-10 rounded-[10px] border border-line-strong bg-surface" />
                <span className="size-10 rounded-[14px] border border-line-strong bg-surface" />
                <span className="size-10 rounded-[20px] border border-line-strong bg-surface" />
                <Badge tone="primary">Pill</Badge>
                <Avatar name="Ada Lovelace" size="md" />
              </div>
              <p className="text-ink-muted">
                Flat panels: a hairline border and a deep soft shadow; the border brightens on hover.
              </p>
            </div>
          </div>
        </Panel>

        <Panel
          title="Buttons"
          description="Every variant and state. Hover, press and Tab through the first row."
          icon={SquareMousePointer}
        >
          <div className="flex flex-col gap-4">
            {STATES.map(([label, force]) => (
              <div key={label}>
                <p className="mb-1.5 text-overline font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
                <div className="flex flex-wrap gap-2">
                  <Button icon={Plus} data-force={force}>
                    Primary
                  </Button>
                  <Button variant="ink" icon="add" data-force={force}>
                    Page action
                  </Button>
                  <Button variant="secondary" icon={Pencil} data-force={force}>
                    Secondary
                  </Button>
                  <Button variant="ghost" data-force={force}>
                    Ghost
                  </Button>
                  <Button variant="danger" icon={Trash2} data-force={force}>
                    Danger
                  </Button>
                  <Button variant="secondary" icon={Pencil} iconOnly label="Edit" data-force={force} />
                </div>
              </div>
            ))}
            <div>
              <p className="mb-1.5 text-overline font-semibold tracking-wider text-ink-muted uppercase">
                Loading, disabled and links
              </p>
              <div className="flex flex-wrap gap-2">
                <Button loading>Saving</Button>
                <Button variant="secondary" loading>
                  Loading
                </Button>
                <Button icon={Save} disabled>
                  Disabled
                </Button>
                <Button variant="secondary" disabled>
                  Disabled
                </Button>
                <Button variant="ghost" disabled>
                  Disabled
                </Button>
                <Button variant="danger" icon={Trash2} disabled>
                  Disabled
                </Button>
                <LinkButton to="/style-guide" icon={Mail}>
                  Link styled as button
                </LinkButton>
              </div>
            </div>
            <p className="text-small text-ink-muted">
              38px high (44px on phones). Pressed moves 1px down unless reduced motion is on. Disabled buttons use quiet
              colours; a loading button keeps its colours and shows a waiting cursor. Icon-only buttons always have a
              label for screen readers and a tooltip.
            </p>
          </div>
        </Panel>

        <Panel
          title="Person picker and files"
          description="SearchSelect (the search is inside the list; one or several) and AttachmentsEditor / FileList"
          icon={Paperclip}
        >
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              <SearchSelect
                label="Assignee"
                value={picked}
                onChange={setPicked}
                groups={PICKER_GROUPS}
                placeholder="Choose a person…"
                hint="Open it and type: the list narrows and keeps its groups. Arrows, Enter and Escape work."
              />
              <SearchSelect
                label="Several people"
                multiple
                value={pickedMany}
                onChange={setPickedMany}
                groups={PICKER_GROUPS}
                placeholder="Choose people…"
                hint="Several values: the list stays open; the chosen ones are pills you can remove."
              />
            </div>
            <AttachmentsEditor
              files={EXAMPLE_FILES}
              canAdd
              max={10}
              onUpload={async () => {}}
              onRemove={async () => {}}
            />
          </div>
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title="Form fields" icon={Pencil}>
            <div className="flex flex-col gap-4">
              <TextField label="Display name" placeholder="e.g. Sam Khan" hint="How colleagues see your name." />
              <TextField label="With an error" defaultValue="not-an-email" error="Enter a valid email address." />
              <TextField label="Disabled" defaultValue="EMP-0001" disabled />
              <SelectField
                label="Select with an error"
                placeholder="Choose a manager"
                error="Choose who this person reports to."
                options={[{ value: 'm', label: 'Test Manager' }]}
              />
              <PasswordField label="Password" defaultValue="example-passphrase" />
              <TextAreaField label="Text area (TextAreaField)" placeholder="Longer text, e.g. a project description" />
              <div className="flex flex-wrap gap-1.5">
                <ProjectStatusBadge status="ACTIVE" />
                <ProjectStatusBadge status="ON_HOLD" />
                <ProjectStatusBadge status="ACTIVE" archived />
                <PriorityBadge value="LOW" />
                <PriorityBadge value="HIGH" />
                <PriorityBadge value="CRITICAL" />
              </div>
              <SelectField
                label="Role"
                options={[
                  { value: 'EMPLOYEE', label: 'Employee' },
                  { value: 'MANAGER', label: 'Manager' },
                ]}
              />
              <FilterBar>
                <SearchInput value="" onChange={() => {}} placeholder="Search name, code or email…" />
                <FilterSelect
                  label="Status"
                  value="ACTIVE"
                  onChange={() => {}}
                  options={[
                    { value: 'ACTIVE', label: 'Active' },
                    { value: 'ALL', label: 'All statuses' },
                  ]}
                />
              </FilterBar>
              <ReportingPolicyField value={policy} onChange={setPolicy} companyDefault />
              <p className="text-small text-ink-muted">
                Press Tab into a field to see its focus ring: the border turns blue with a soft halo and a 1px outline
                (red on a field with an error). Errors always have an icon, never colour alone.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <Checkbox checked={checked} onChange={setChecked} label="Checkbox" />
                <Checkbox checked onChange={() => {}} label="Changed, not saved" changed />
                <Checkbox checked locked lockedReason="Admin only" label="Locked" />
                <TextButton icon={Pencil} onClick={() => setReauthOpen(true)}>
                  Text button (opens the password dialog)
                </TextButton>
              </div>
            </div>
          </Panel>

          <div className="flex flex-col gap-4">
            <Panel title="Badges, alerts and people" icon={Shapes}>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="success">Active</Badge>
                <Badge tone="warning">Invited</Badge>
                <Badge tone="danger">Overdue</Badge>
                <Badge tone="info">In review</Badge>
                <Badge tone="primary">Manager</Badge>
                <Badge>Inactive</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <TaskStatusBadge status="TODO" />
                <TaskStatusBadge status="IN_PROGRESS" />
                <TaskStatusBadge status="BLOCKED" />
                <TaskStatusBadge status="IN_REVIEW" />
                <TaskStatusBadge status="COMPLETED" />
                <OverdueBadge />
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <Alert tone="success">Employee saved.</Alert>
                <Alert tone="warning">The invitation email could not be sent.</Alert>
                <Alert tone="error" title="Could not save">
                  Some fields are not valid.
                </Alert>
                <Alert tone="info">Your session has ended. Please sign in again.</Alert>
              </div>
            </Panel>

            <Panel title="Panel with details" description="Panel + DetailList" icon={LayoutPanelTop}>
              <DetailList
                items={[
                  { label: 'Status', value: <EmployeeStatusBadge status="ACTIVE" accountStatus="ACTIVE" /> },
                  { label: 'Role', value: <RoleBadge role={{ code: 'MANAGER', name: 'Manager' }} /> },
                  { label: 'Code', value: <CodeChip>EMP-0001</CodeChip> },
                ]}
              />
            </Panel>
          </div>
        </div>

        <Panel
          title="Table"
          description="Real employees from the database (first three)"
          icon={Table2}
          bodyClassName=""
        >
          {rows === null ? (
            <Spinner className="p-4" />
          ) : rows.length === 0 ? (
            <EmptyState icon={Users} title="No employees yet" />
          ) : (
            <>
              <Table>
                <TableHead>
                  <SortTh column="name" sort="name" order={nameOrder} onSort={(_, order) => setNameOrder(order)}>
                    Name (SortTh)
                  </SortTh>
                  <Th>Code</Th>
                  <Th>Role</Th>
                  <Th>Status</Th>
                </TableHead>
                <TableBody>
                  <TableGroupRow colSpan={4}>Group row (TableGroupRow)</TableGroupRow>
                  {sortedRows.map((row) => (
                    <Tr key={row.id}>
                      <Td>
                        <span className="flex items-center gap-2.5">
                          <Avatar name={row.displayName} muted={row.status === 'INACTIVE'} />
                          <span className="font-medium">{row.displayName}</span>
                        </span>
                      </Td>
                      <Td>
                        <CodeChip>{row.employeeCode}</CodeChip>
                      </Td>
                      <Td>
                        <RoleBadge role={row.role} />
                      </Td>
                      <Td>
                        <EmployeeStatusBadge status={row.status} accountStatus={row.accountStatus} />
                      </Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
              <div className="border-t border-line">
                <Pagination page={1} limit={3} total={rows.length} onPageChange={() => {}} />
              </div>
              <p className="border-t border-line px-4 py-2.5 text-small text-ink-muted">
                A number that opens its records (CountLink):{' '}
                <CountLink value={rows.length} to="/employees" label={`${rows.length} employees, open the list`} />{' '}
                shown here; zero is plain text: <CountLink value={0} to="/employees" label="none" />
              </p>
              <p className="border-t border-line px-4 pt-3 text-small text-ink-muted">
                The same people with <code>stack</code>: on a phone each row becomes a card (narrow the window to see
                it). For lists whose first column names the row; never with sortable columns.
              </p>
              <Table stack>
                <TableHead>
                  <Th>Name</Th>
                  <Th>Code</Th>
                  <Th>Status</Th>
                </TableHead>
                <TableBody>
                  {rows.map((row) => (
                    <Tr key={row.id}>
                      <Td>
                        <span className="font-medium">{row.displayName}</span>
                      </Td>
                      <Td>
                        <CodeChip>{row.employeeCode}</CodeChip>
                      </Td>
                      <Td>
                        <EmployeeStatusBadge status={row.status} accountStatus={row.accountStatus} />
                      </Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title="Empty state" icon={Inbox} bodyClassName="">
            <EmptyState
              icon={Users}
              title="No employees found"
              action={<Button variant="secondary">Clear filters</Button>}
            >
              Try a different search or filter.
            </EmptyState>
            <div className="flex flex-col items-center gap-3 border-t border-line px-4 py-5 text-center">
              <Illustration icon={LockKeyhole} className="w-48" />
              <p className="max-w-sm text-small text-ink-muted">
                <code>Illustration</code> — the line-and-node drawing of the empty states, the sign-in pages and the
                page messages (<code>StatusMessage</code>: page not found, no access, server unreachable). Decorative:
                the text next to it always says what it means.
              </p>
            </div>
          </Panel>

          <Panel title="People list, dialog and loading" icon={Component}>
            {rows?.length > 0 && (
              <PersonList
                people={rows.map((row) => ({
                  id: row.id,
                  name: row.displayName,
                  to: `/employees/${row.id}`,
                  detail: row.employeeCode,
                }))}
              />
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => setDialogOpen(true)}>
                Open a dialog
              </Button>
              <Spinner />
            </div>
          </Panel>
        </div>

        <Panel
          title="KPI cards"
          description="KpiCard + KpiGrid (Stage 18C) — number counts up, gradient icon tile, faint glow, lifts on hover"
        >
          <KpiGrid>
            <KpiCard label="Completion this week" value={86} suffix="%" icon={CheckCircle2} hint="Example number" />
            <KpiCard
              label="Overdue"
              value={4}
              tone="danger"
              icon={AlertTriangle}
              to="/style-guide"
              hint="Links to its list"
            />
            <KpiCard label="Due in 48h" value={7} tone="warning" icon={Clock} />
            <KpiCard
              label="Avg. resolution time"
              value={null}
              tone="neutral"
              icon={Timer}
              hint="Unknown values show —"
            />
          </KpiGrid>
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title="Numbers" description="StatGrid — every number links to the list it counts">
            <StatGrid
              items={[
                { label: 'Open', value: 12, to: '/style-guide' },
                { label: 'Overdue', value: 3, to: '/style-guide', tone: 'danger' },
                { label: 'Due in the next 7 days', value: 5, to: '/style-guide', tone: 'warning' },
                { label: 'Blocked', value: 0, to: '/style-guide', tone: 'danger' },
              ]}
            />
            <p className="mt-3 text-small text-ink-muted">A tone only colours non-zero values. Example numbers.</p>
          </Panel>
          <Panel title="Board" description="Board, BoardColumn, BoardCard — scrolls sideways inside itself">
            <Board label="Example board">
              <BoardColumn title="To do" count={1}>
                <BoardCard>
                  <span className="font-medium text-ink">Example card</span>
                  <p className="mt-1 text-caption text-ink-muted">Title, number, badges, assignee</p>
                </BoardCard>
              </BoardColumn>
              <BoardColumn title="Blocked" count={0} empty="No tasks." />
            </Board>
          </Panel>
        </div>

        <Panel
          title="Charts"
          description="TrendBars — a value above every week, each week opens its report; no chart library"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-line bg-app bg-grid p-3 sm:p-4">
              <h3 className="mb-2 font-mono text-overline tracking-wider text-ink-muted uppercase">
                Bars · this week blue
              </h3>
              <TrendBars
                label="Example: tasks completed per week"
                items={[
                  { key: 'w1', label: '7 Sep', value: 4, to: '/style-guide' },
                  { key: 'w2', label: '14 Sep', value: 7, to: '/style-guide' },
                  { key: 'w3', label: '21 Sep', value: 0, to: '/style-guide' },
                  { key: 'w4', label: '28 Sep', value: 5, to: '/style-guide' },
                  { key: 'w5', label: '5 Oct', value: 9, to: '/style-guide' },
                ]}
              />
            </div>
            <div className="rounded-xl border border-line bg-app bg-grid p-3 sm:p-4">
              <h3 className="mb-2 font-mono text-overline tracking-wider text-ink-muted uppercase">
                Line · variant=&quot;line&quot;
              </h3>
              <TrendBars
                variant="line"
                label="Example: compliance per week, in percent"
                max={100}
                items={[
                  { key: 'w1', label: '7 Sep', value: 62, display: '62%', to: '/style-guide' },
                  { key: 'w2', label: '14 Sep', value: 85, display: '85%', to: '/style-guide' },
                  { key: 'w3', label: '21 Sep', value: null },
                  { key: 'w4', label: '28 Sep', value: 74, display: '74%', to: '/style-guide' },
                  { key: 'w5', label: '5 Oct', value: 92, display: '92%', to: '/style-guide' },
                ]}
              />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3 text-small text-ink-muted">
            <ProgressBar value={64} />
            <span>ProgressBar · 64% done</span>
          </div>
          <p className="mt-3 text-small text-ink-muted">
            Example numbers. Normal weeks are slate-teal, the highlighted week (by default the last one) blue. An empty
            week shows “—” and no bar or dot (the line breaks); a zero gets a small mark. Use <code>max</code> for
            percentages. Charts sit on the grid texture.
          </p>
        </Panel>

        <Panel
          title="Inbox list"
          description="InboxList, InboxItem — clickable messages with an unread dot"
          bodyClassName=""
        >
          <InboxList>
            <InboxItem
              title="New task: TSK-0012 Write copy"
              body="Maya Rahman assigned this task to you."
              meta="16 Oct 2026, 14:05"
              unread
              onOpen={() => {}}
            />
            <InboxItem
              title="Completed: TSK-0009 Plan sprint"
              body="Eli Khan marked it completed."
              meta="15 Oct 2026, 17:40"
              onOpen={() => {}}
            />
          </InboxList>
        </Panel>

        <Panel
          title="Cards / Table switch and tags"
          description="Segmented, Tag and CodeChip — the task lists use the switch; the choice is remembered in the browser."
        >
          <div className="flex flex-wrap items-center gap-3">
            <TaskLayoutSwitch value={layout} onChange={setLayout} />
            <CodeChip>TSK-0001</CodeChip>
            <Tag>PRJ-0001</Tag>
            <Tag>Oracle SQL</Tag>
          </div>
          <p className="mt-3 text-small text-ink-muted">
            Pills in monospace. A Segmented button tells screen readers which view is on (aria-pressed); Tag is a
            neutral label, Badge a coloured status, CodeChip a record number.
          </p>
        </Panel>

        <Panel
          title="Tabs"
          description="Tabs — page-level views that each have their own URL (e.g. My tasks / Team tasks)."
        >
          <Tabs
            label="Example tabs"
            items={[
              { to: '/style-guide', label: 'Current page' },
              { to: '/tasks/mine', label: 'My tasks' },
              { to: '/tasks/team', label: 'Team tasks' },
            ]}
          />
          <p className="mt-3 text-small text-ink-muted">
            Underline tabs on a hairline; the current one is bold with a navy line. Scrolls sideways inside itself on
            narrow screens.
          </p>
        </Panel>

        <Panel title="Grove parts" description="Stage 16C: table tools, filter pills, pulse strip, evidence, drawer">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="flex flex-col gap-2">
              <h3 className="text-small font-bold text-ink">Table tools</h3>
              <div className="flex flex-wrap items-center gap-2">
                <DensityToggle />
                <ColumnChooser
                  columns={EXAMPLE_COLUMNS}
                  shown={exampleColumns.shown}
                  onChange={exampleColumns.setShown}
                />
              </div>
              <p className="text-small text-ink-muted">
                Row height applies to every table and is remembered per browser. Columns shown here:{' '}
                {EXAMPLE_COLUMNS.filter((c) => exampleColumns.isShown(c.key))
                  .map((c) => c.label)
                  .join(', ')}
                .
              </p>
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-small font-bold text-ink">Filter pills</h3>
              <div className="flex flex-wrap items-center gap-2">
                {pills.map(([label, value]) => (
                  <FilterPill
                    key={label}
                    label={label}
                    value={value}
                    onRemove={() => setPills(pills.filter((p) => p[0] !== label))}
                  />
                ))}
                <FilterPill label="Entity" value="Olive Softs" />
              </div>
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-small font-bold text-ink">Pulse strip</h3>
              <ul className="flex flex-col gap-2">
                {PULSE_EXAMPLES.map(([label, props]) => (
                  <li key={label} className="grid grid-cols-[110px_1fr] items-center gap-3 text-small">
                    <span className="text-ink-muted">{label}</span>
                    <PulseStrip {...props} />
                  </li>
                ))}
              </ul>
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-small font-bold text-ink">Evidence and drawer</h3>
              <EvidenceLine to="/hrms/attendance">attendance_days · Support · 20 working days</EvidenceLine>
              <div>
                <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
                  Open drawer
                </Button>
              </div>
            </section>
          </div>
        </Panel>

        <Panel title="Navigation" description="The sidebar and header around this page are the real components.">
          <p className="text-small text-ink-muted">
            The header holds the logo, the sliding Attendance &amp; HR / Task Operations switch (Alt+1 / Alt+2) for
            people with both workspaces, search (Ctrl K / ⌘ K), the sun/moon button, the bell and the account avatar.
            Its second row is the tab navigation: the current menu has its icon in the accent and a sliding underline.
            Below 1024px the ☰ button opens the menu as a slide-in panel with 44px rows.
          </p>
        </Panel>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Example dialog"
        description="Native dialog: focus stays inside and Escape closes it."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setDialogOpen(false)}>Confirm</Button>
          </>
        }
      >
        <p className="text-ink-muted">Dialogs have a thin border and a dimmed backdrop — no shadow.</p>
      </Dialog>
      <Dialog
        drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Example drawer"
        description="A quick look at a record next to the list."
      >
        <p className="text-ink-muted">
          Drawers are full-height on the right, with the same focus handling as dialogs: focus stays inside, Escape and
          Close return to the button that opened it.
        </p>
      </Dialog>
      {reauthOpen && (
        <ConfirmPasswordDialog onConfirmed={() => setReauthOpen(false)} onCancel={() => setReauthOpen(false)} />
      )}
    </>
  );
}
