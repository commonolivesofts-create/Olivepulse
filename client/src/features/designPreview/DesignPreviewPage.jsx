import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowRight,
  Bold,
  Check,
  FolderKanban,
  LayoutGrid,
  ListPlus,
  ListTodo,
  Monitor,
  PanelLeft,
  PanelTop,
  Plus,
  Save,
  Smartphone,
  Table2,
  Trash2,
} from 'lucide-react';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CodeChip } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { HealthWidget } from '../home/DashboardWidgets.jsx';
import { fetchDashboard } from '../home/homeApi.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { PRIORITIES } from '../projects/projectLabels.js';
import { rateLabel } from '../reports/reportLabels.js';
import { TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { TaskTable } from '../tasks/TaskTable.jsx';
import { TASK_STATUSES, taskStatus } from '../tasks/taskLabels.js';
import { listTasks } from '../tasks/tasksApi.js';
import { BarChart, NodesIllustration, ProgressBar, Segmented, Tag, TaskCards, TrendLine } from './PreviewParts.jsx';
import { CommandPalette, SidebarShell, TopBarShell } from './PreviewShells.jsx';
import { CONTRAST_PAIRS, PALETTE, SWATCHES, contrast, themeVariables } from './previewTheme.js';
import './designPreview.css';

/*
 * TEMPORARY — Stage 5G step 1: an Admin-only preview of the new visual identity (/design-preview), with real
 * components and real data. Nothing outside this page changes. Removed at the end of Stage 5G.
 */

const loadDashboard = (signal) => fetchDashboard(signal);
const loadTasks = (signal) => listTasks({ status: 'all', sort: 'updatedAt', order: 'desc', limit: 6 }, signal);
const custom = (from, to) => `period=custom&from=${from}&to=${to}`;
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const weekLabel = (from) => {
  const [y, m, d] = from.split('-').map(Number);
  return shortDate.format(new Date(y, m - 1, d));
};
const systemTheme = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

export function DesignPreviewPage() {
  const [params, setParams] = useSearchParams();
  const frame = params.get('frame') === '1';
  const nav = params.get('nav') === 'A' ? 'A' : 'B';
  const theme = params.get('theme') ?? systemTheme();
  const width = params.get('width') ?? 'desktop';
  const [current, setCurrent] = useState('/');
  const [paletteOpen, setPaletteOpen] = useState(false);

  const set = useCallback(
    (key, value) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(key, value);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const toggleTheme = useCallback(() => set('theme', theme === 'dark' ? 'light' : 'dark'), [set, theme]);

  // Ctrl K / ⌘ K opens the command palette.
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rootProps = {
    className: 'p5g min-h-screen',
    'data-theme': theme,
    style: { ...themeVariables(theme), colorScheme: theme },
  };

  if (!frame && width !== 'desktop') {
    const frameSrc = (t) => `/design-preview?frame=1&nav=${nav}&theme=${t}`;
    const themes = width === 'phone-both' ? ['dark', 'light'] : [theme];
    return (
      <div {...rootProps}>
        <div className="p5g-grid flex min-h-screen flex-wrap items-start justify-center gap-8 px-4 pt-8 pb-32">
          {themes.map((t) => (
            <figure key={t} className="flex flex-col items-center gap-2">
              <iframe
                title={`Phone preview, ${t} theme, option ${nav}`}
                src={frameSrc(t)}
                className="h-[844px] w-[390px] max-w-full rounded-[28px] border-4 border-line-strong bg-app"
              />
              <figcaption className="font-mono text-caption text-ink-muted">
                390 × 844 · {t} · option {nav}
              </figcaption>
            </figure>
          ))}
        </div>
        <PreviewControls nav={nav} theme={theme} width={width} set={set} />
      </div>
    );
  }

  const Shell = nav === 'A' ? SidebarShell : TopBarShell;
  return (
    <div {...rootProps}>
      <Shell
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenPalette={() => setPaletteOpen(true)}
        current={current}
        onPick={setCurrent}
      >
        <PreviewContent theme={theme} onOpenPalette={() => setPaletteOpen(true)} />
      </Shell>
      {paletteOpen && (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          onPick={setCurrent}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}
      {!frame && <PreviewControls nav={nav} theme={theme} width={width} set={set} />}
    </div>
  );
}

/** Floating preview controls (not part of the design): navigation option, theme and width. */
function PreviewControls({ nav, theme, width, set }) {
  return (
    <div className="fixed inset-x-0 bottom-3 z-[45] flex justify-center px-2">
      <div className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-3xl border border-line-strong bg-(--color-raised) p-2">
        <span className="px-2 font-mono text-overline tracking-wider text-ink-muted uppercase">Preview</span>
        <Segmented
          size="sm"
          label="Navigation option"
          value={nav}
          onChange={(value) => set('nav', value)}
          options={[
            { value: 'A', label: 'A · Sidebar', icon: PanelLeft },
            { value: 'B', label: 'B · Top bar', icon: PanelTop },
          ]}
        />
        <Segmented
          size="sm"
          label="Theme"
          value={theme}
          onChange={(value) => set('theme', value)}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
        />
        <Segmented
          size="sm"
          label="Width"
          value={width}
          onChange={(value) => set('width', value)}
          options={[
            { value: 'desktop', label: 'Desktop', icon: Monitor },
            { value: 'phone', label: 'Phone', icon: Smartphone },
            { value: 'phone-both', label: 'Phone ×2' },
          ]}
        />
        <Link
          to="/"
          className="rounded-full px-3 py-1 text-small text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
        >
          Exit
        </Link>
      </div>
    </div>
  );
}

function Section({ id, number, title, description, actions, children }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-small text-ink-muted">{number}</p>
          <h2 id={id} className="mt-1 text-[22px] leading-tight font-semibold text-ink">
            {title}
          </h2>
          {description && <p className="mt-1 max-w-2xl text-ink-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function PreviewContent({ theme, onOpenPalette }) {
  const { me, hasPermission } = useAuth();
  return (
    <div className="flex flex-col gap-14">
      <PageHeader
        title={`Welcome, ${me.employee.displayName}`}
        description={`${me.role.name} · ${me.employee.employeeCode} · Stage 5G preview with your real data`}
        actions={
          <>
            <Button variant="secondary" onClick={onOpenPalette}>
              Command palette
            </Button>
            {hasPermission('tasks.create') && (
              <LinkButton to="/tasks/new" variant="primary" icon={ListPlus}>
                New task
              </LinkButton>
            )}
          </>
        }
      />
      <DashboardSection />
      <TasksSection />
      <FormSection />
      <ButtonsSection />
      <BadgesSection />
      <DialogSection />
      <EmptyAndSignInSection />
      <PaletteSection theme={theme} />
    </div>
  );
}

/* ---------------- 01 Home dashboard ---------------- */

function DashboardSection() {
  const { me } = useAuth();
  const { data, error, loading } = useApiData(loadDashboard);
  const seesOthers = me.role.dataScope !== 'SELF';

  let body;
  if (loading && !data) body = <Spinner />;
  else if (error) body = <Alert tone="error" title="Could not load the dashboard." />;
  else if (!data.setup) body = <Alert tone="info" title="Daily reporting is not set up yet, so there are no trends." />;
  else {
    const week = data.thisWeek;
    const range = custom(week.from, week.to);
    const current = data.trends.at(-1)?.from;
    const bars = data.trends.map((w) => ({
      key: w.from,
      label: weekLabel(w.from),
      value: w.completed,
      to: `/reports/employees?${custom(w.from, w.to)}`,
    }));
    const line = data.trends.map((w) => ({
      key: w.from,
      label: weekLabel(w.from),
      value: w.rate,
      display: rateLabel(w.rate),
    }));
    body = (
      <div className="flex flex-col gap-4">
        {/* The big card, after the reference */}
        <section className="grid gap-6 rounded-[16px] border border-line bg-surface p-5 sm:p-7 lg:grid-cols-[1fr_1.2fr] lg:gap-8">
          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-small text-ink-muted">01</span>
              <span className="rounded-full border border-line-strong bg-surface-alt px-2.5 py-0.5 font-mono text-[11.5px] text-primary">
                This week · {formatDate(week.from)} – {formatDate(week.to)}
              </span>
            </div>
            <h3 className="mt-5 text-[30px] leading-[1.1] font-semibold text-ink sm:text-[34px]">
              Daily updates and finished work
            </h3>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-muted">
              {seesOthers ? 'You and the people you see' : 'Your week'}. Every number opens the report it comes from, so
              the two always agree.
            </p>
            <dl className="mt-6 grid max-w-sm grid-cols-2 gap-4">
              <div>
                <dt className="font-mono text-overline tracking-wider text-ink-muted uppercase">Compliance</dt>
                <dd className="mt-1">
                  <Link
                    to={`/reports/daily-compliance?${range}`}
                    className="font-mono text-[32px] leading-none font-semibold tracking-tight text-primary hover:underline"
                  >
                    {rateLabel(week.rate)}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="font-mono text-overline tracking-wider text-ink-muted uppercase">Completed</dt>
                <dd className="mt-1">
                  <Link
                    to={`/reports/employees?${range}`}
                    className="font-mono text-[32px] leading-none font-semibold tracking-tight text-ink hover:text-primary hover:underline"
                  >
                    {week.completed}
                  </Link>
                </dd>
              </div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-1.5">
              <Tag>8-week trend</Tag>
              <Tag>Company time zone</Tag>
              <Tag>Monday – Sunday</Tag>
            </div>
            <Link
              to={`/reports/daily-compliance?${range}`}
              className="mt-6 inline-flex items-center gap-1.5 self-start font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Open the compliance report <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="p5g-grid grid gap-6 rounded-[12px] border border-line bg-app p-4 sm:grid-cols-2 sm:p-5">
            <div>
              <h4 className="mb-3 font-mono text-overline tracking-wider text-ink-muted uppercase">Tasks completed</h4>
              <BarChart label="Tasks completed per week" labelPrefix="week of" highlightKey={current} items={bars} />
            </div>
            <div>
              <h4 className="mb-3 font-mono text-overline tracking-wider text-ink-muted uppercase">Compliance, %</h4>
              <TrendLine label="Daily update compliance per week, in percent" items={line} />
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {data.tasks && (
            <Panel title="Work by status" description="Tasks you can see, as they are now" icon={ListTodo}>
              <StatGrid
                columns={4}
                items={['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW'].map((status) => ({
                  label: taskStatus(status).label,
                  value: data.tasks.byStatus[status] ?? 0,
                  to: `/reports/tasks?status=${status}&when=any`,
                  tone: status === 'BLOCKED' ? 'danger' : 'default',
                }))}
              />
            </Panel>
          )}
          <Panel
            title={seesOthers ? 'Projects' : 'Your projects'}
            description={`${data.projects.total} active`}
            icon={FolderKanban}
          >
            {data.projects.top.length === 0 ? (
              <p className="text-ink-muted">No active projects.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.projects.top.map((row) => (
                  <li
                    key={row.project.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0"
                  >
                    <Link
                      to={`/projects/${row.project.id}`}
                      className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary hover:underline"
                    >
                      {row.project.name}
                    </Link>
                    {row.overdue > 0 && <Badge tone="danger">{row.overdue} overdue</Badge>}
                    <ProgressBar
                      value={row.completionPct}
                      label={`${rateLabel(row.completionPct)} done, ${row.completed} of ${row.tasks} tasks`}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <HealthWidget />
        </div>
      </div>
    );
  }

  return (
    <Section
      id="p5g-home"
      number="01"
      title="Home dashboard"
      description="Real numbers from your database. The big card follows the reference: bars in teal with this week in amber, the compliance trend as a thin amber line with a soft fill."
    >
      {body}
    </Section>
  );
}

/* ---------------- 02 Tasks: Cards / Table ---------------- */

function TasksSection() {
  const { data, meta, error, loading } = useApiData(loadTasks);
  const [view, setView] = useState('table');
  let body;
  if (loading && !data) body = <Spinner />;
  else if (error) body = <Alert tone="error" title="Could not load tasks." />;
  else if (data.length === 0) body = <p className="text-ink-muted">No tasks yet.</p>;
  else if (view === 'cards') body = <TaskCards rows={data} />;
  else
    body = (
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <TaskTable rows={data} />
      </section>
    );

  return (
    <Section
      id="p5g-tasks"
      number="02"
      title="Tasks"
      description="The real task table (on phones each row becomes a card) and the same rows as cards."
      actions={
        <div className="flex flex-wrap items-center gap-3">
          {meta && (
            <span className="font-mono text-caption text-ink-muted">
              -- {data.length} of {meta.total} rows
            </span>
          )}
          <Segmented
            label="Show tasks as"
            value={view}
            onChange={setView}
            options={[
              { value: 'cards', label: 'Cards', icon: LayoutGrid },
              { value: 'table', label: 'Table', icon: Table2 },
            ]}
          />
        </div>
      }
    >
      {body}
    </Section>
  );
}

/* ---------------- 03 Form with errors ---------------- */

function FormSection() {
  const [notify, setNotify] = useState(true);
  return (
    <Section id="p5g-form" number="03" title="Form with errors" description="Real fields with their error states.">
      <Panel title="New task" description="Fields marked with an error show it in words and with an icon">
        <form noValidate onSubmit={(event) => event.preventDefault()} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Alert tone="error" title="The task could not be saved" className="md:col-span-2">
            Check the two fields marked below.
          </Alert>
          <TextField label="Title" defaultValue="" error="Enter a title." />
          <SelectField
            label="Priority"
            placeholder="Choose a priority"
            options={PRIORITIES}
            defaultValue=""
            error="Choose a priority."
          />
          <TextField label="Due date" type="date" hint="Optional. Shown in the company time zone." />
          <PasswordField label="Confirm with your password" autoComplete="off" hint="Needed for sensitive changes." />
          <TextAreaField
            label="Description"
            className="md:col-span-2"
            defaultValue="Move the legacy compliance export to the new report engine."
          />
          <div className="md:col-span-2">
            <Checkbox checked={notify} onChange={setNotify} label="Email the assignee" />
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4 md:col-span-2">
            <Button variant="secondary">Cancel</Button>
            <Button type="submit" icon={Save}>
              Save task
            </Button>
          </div>
        </form>
      </Panel>
    </Section>
  );
}

/* ---------------- 04 Buttons ---------------- */

const STATES = [
  ['Default', {}],
  ['Hover', { 'data-force': 'hover' }],
  ['Pressed', { 'data-force': 'pressed' }],
  ['Focus', { 'data-force': 'focus' }],
  ['Disabled', { disabled: true }],
  ['Loading', { loading: true }],
];

function ButtonsSection() {
  const variants = [
    ['primary', 'Save', Check],
    ['secondary', 'Export', null],
    ['ghost', 'Cancel', null],
    ['danger', 'Delete', Trash2],
  ];
  return (
    <Section
      id="p5g-buttons"
      number="04"
      title="Buttons in every state"
      description="Pill buttons: amber with dark text for the main action, thin borders for the rest."
    >
      <section className="overflow-x-auto rounded-lg border border-line bg-surface p-4 sm:p-5">
        <table className="w-full min-w-[42rem] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr>
              <th className="pr-3 text-overline font-normal tracking-wider text-ink-muted uppercase">Variant</th>
              {STATES.map(([state]) => (
                <th key={state} className="pr-3 text-overline font-normal tracking-wider text-ink-muted uppercase">
                  {state}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {variants.map(([variant, text, icon]) => (
              <tr key={variant}>
                <td className="pr-3 font-mono text-caption text-ink-muted">{variant}</td>
                {STATES.map(([state, props]) => (
                  <td key={state} className="pr-3">
                    <Button variant={variant} icon={icon ?? undefined} {...props}>
                      {text}
                    </Button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="mr-1 font-mono text-caption text-ink-muted">icon only</span>
          <Button variant="secondary" iconOnly icon={Plus} label="Add" />
          <Button variant="ghost" iconOnly icon={Bold} label="Bold" />
          <Button iconOnly icon={Check} label="Confirm" />
        </div>
      </section>
    </Section>
  );
}

/* ---------------- 05 Badges and tags ---------------- */

function BadgesSection() {
  return (
    <Section
      id="p5g-badges"
      number="05"
      title="Badges, tags and codes"
      description="Pills in monospace. Status colours stay meaningful; amber is kept for the accent."
    >
      <section className="grid grid-cols-1 gap-5 rounded-lg border border-line bg-surface p-4 sm:p-5 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-small font-semibold text-ink">Task status</h3>
          <div className="flex flex-wrap gap-1.5">
            {TASK_STATUSES.map((status) => (
              <TaskStatusBadge key={status.value} status={status.value} />
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-small font-semibold text-ink">Priority</h3>
          <div className="flex flex-wrap gap-1.5">
            {PRIORITIES.map((p) => (
              <PriorityBadge key={p.value} value={p.value} />
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-small font-semibold text-ink">Tones</h3>
          <div className="flex flex-wrap gap-1.5">
            {['neutral', 'primary', 'success', 'warning', 'danger', 'info'].map((tone) => (
              <Badge key={tone} tone={tone}>
                {tone}
              </Badge>
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-small font-semibold text-ink">Codes, tags and people</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <CodeChip>TSK-0001</CodeChip>
            <CodeChip>EMP-0042</CodeChip>
            <Tag>Oracle SQL</Tag>
            <Tag>Daily reports</Tag>
            <Avatar name="Ada Lovelace" size="md" />
            <Avatar name="Grace Hopper" muted />
          </div>
        </div>
      </section>
    </Section>
  );
}

/* ---------------- 06 Dialog ---------------- */

function DialogSection() {
  const [open, setOpen] = useState(false);
  return (
    <Section
      id="p5g-dialog"
      number="06"
      title="Dialog"
      description="The real dialog: rounder corners, thin border, a dark backdrop and no shadow."
    >
      <section className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-4 sm:p-5">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Open the dialog
        </Button>
        <span className="text-small text-ink-muted">Press Ctrl K anywhere for the command palette.</span>
      </section>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cancel this task?"
        description="TSK-0001 · Move the compliance export"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep the task
            </Button>
            <Button variant="danger" icon={Trash2} onClick={() => setOpen(false)}>
              Cancel task
            </Button>
          </>
        }
      >
        <TextAreaField label="Reason" hint="Shown in the task history." rows={3} />
      </Dialog>
    </Section>
  );
}

/* ---------------- 07 Empty state and sign-in ---------------- */

function EmptyAndSignInSection() {
  return (
    <Section
      id="p5g-empty"
      number="07"
      title="Empty state and sign-in"
      description="Line-and-node illustrations in the same style, on the grid texture."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.4fr]">
        <section className="p5g-grid flex flex-col items-center rounded-lg border border-line bg-surface px-5 py-8 text-center">
          <NodesIllustration className="w-full max-w-72" />
          <p className="mt-4 font-heading text-heading font-semibold text-ink">No tasks need you today</p>
          <p className="mt-1 max-w-sm text-ink-muted">
            New tasks assigned to you will appear here, and you will get a notification.
          </p>
          <div className="mt-4">
            <Button variant="secondary" icon={ListTodo}>
              See all tasks
            </Button>
          </div>
        </section>

        <section className="grid overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-2">
          <form className="flex flex-col gap-4 p-6" onSubmit={(event) => event.preventDefault()}>
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-(--color-fill)" aria-hidden="true" />
              <span className="font-mono text-caption text-ink-muted">olivepulse / sign in</span>
            </span>
            <h3 className="text-[24px] leading-tight font-semibold text-ink">Welcome back</h3>
            <TextField label="Work email" type="email" autoComplete="off" placeholder="name@company.com" />
            <PasswordField label="Password" autoComplete="off" />
            <Button type="submit" className="w-full">
              Sign in
            </Button>
            <a href="/forgot-password" className="self-start text-small font-medium text-primary hover:underline">
              Forgot your password?
            </a>
          </form>
          <div className="p5g-grid hidden items-center justify-center border-l border-line bg-app p-4 sm:flex">
            <NodesIllustration centre="lock" className="w-full max-w-80" />
          </div>
        </section>
      </div>
    </Section>
  );
}

/* ---------------- 08 Palette ---------------- */

function PaletteSection({ theme }) {
  const colours = PALETTE[theme];
  return (
    <Section
      id="p5g-palette"
      number="08"
      title={`Palette · ${theme}`}
      description="Every colour is a token; each theme has its own set. Contrast is worked out from the same values."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SWATCHES.map(([name, use]) => (
              <li key={name} className="flex items-center gap-3">
                <span
                  className="size-9 shrink-0 rounded-[10px] border border-line-strong"
                  style={{ background: colours[name] }}
                  aria-hidden="true"
                />
                <span className="min-w-0 leading-tight">
                  <span className="block font-mono text-caption text-ink">
                    {name} <span className="text-ink-muted">{colours[name]}</span>
                  </span>
                  <span className="block truncate text-caption text-ink-muted">{use}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <h3 className="mb-2 text-small font-semibold text-ink">Contrast (WCAG AA)</h3>
          <ul className="divide-y divide-line">
            {CONTRAST_PAIRS.map(([fg, bg, min, label]) => {
              const ratio = contrast(colours[fg], colours[bg]);
              return (
                <li key={`${fg}-${bg}`} className="flex items-center gap-3 py-1.5">
                  <span
                    className="flex h-6 w-9 shrink-0 items-center justify-center rounded-md border border-line font-mono text-[11px] font-semibold"
                    style={{ background: colours[bg], color: colours[fg] }}
                    aria-hidden="true"
                  >
                    {/* 3:1 pairs are borders and chart marks, not text: shown as a line */}
                    {min === 3 ? <span className="block h-1 w-5 rounded-full bg-current" /> : 'Aa'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-small text-ink">{label}</span>
                  <span className="font-mono text-caption text-ink-muted tabular-nums">
                    {ratio.toFixed(2)} / {min}
                  </span>
                  <Badge tone={ratio >= min ? 'success' : 'danger'}>{ratio >= min ? 'pass' : 'fail'}</Badge>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-[26px] leading-tight font-semibold tracking-tight text-ink">Geist — headings and text</p>
            <p className="mt-1 font-mono text-small text-ink-muted">Geist Mono — TSK-0001 · 86% · 12 Oct · Ctrl K</p>
          </div>
        </section>
      </div>
    </Section>
  );
}
