import {
  Activity,
  Banknote,
  Building,
  DoorOpen,
  MessageCircleQuestion,
  FileText,
  FileClock,
  Workflow,
  Send,
  CheckCheck,
  ClipboardList,
  HandCoins,
  Calculator,
  Gavel,
  Layers,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  CalendarDays,
  CalendarHeart,
  Clock,
  CalendarRange,
  Timer,
  FileSpreadsheet,
  Cog,
  Palmtree,
  Wallet,
  Settings2,
  CheckSquare,
  CalendarSearch,
  Fingerprint,
  HeartPulse,
  FileBarChart2,
  FileBarChart,
  Scale,
  UserCog,
  Blocks,
  CalendarCheck,
  CalendarCog,
  FolderKanban,
  House,
  KeyRound,
  Mail,
  MailCheck,
  ListChecks,
  MonitorCog,
  MonitorSmartphone,
  NotebookPen,
  Network,
  Palette,
  ScrollText,
  ShieldCheck,
  Smartphone,
  SlidersHorizontal,
  UserRound,
  Users,
} from '../ui/symbols.jsx';

/** People whose role only lets them see themselves get their own profile instead of an employee list. */
const seesOthers = (me) => me.role.dataScope !== 'SELF';

/**
 * The menu of the top bar (Stage 5G, Amendment 7.2-B option B). Items with `permission` are shown only to users who
 * have it; `when` adds extra conditions — the same rules as the API, so each role sees exactly the pages it may
 * open. `also` lists pages that are not in the menu but belong to an item (they highlight it).
 * `app` marks a group as part of Task management ('tasks') or the HRMS ('hrms'); groups without it are shared.
 * An item can carry its own `app` inside a shared group (Stage 18E: the daily-update admin pages are Tasks only).
 * Features are added here in the stage that builds them — no links to unbuilt pages (decision D-11).
 */
export const NAV_GROUPS = [
  { label: 'Home', items: [{ to: '/', label: 'Home', icon: House }] },
  {
    label: 'Work',
    app: 'tasks',
    items: [
      { to: '/tasks', label: 'Tasks', icon: ListChecks, permission: 'tasks.view' },
      { to: '/daily-updates', label: 'Daily updates', icon: NotebookPen, permission: 'daily_reports.submit_own' },
      { to: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects.view' },
    ],
  },
  {
    label: 'People',
    items: [
      { to: '/employees', label: 'Employees', icon: Users, permission: 'employees.view', when: seesOthers },
      { to: '/employees/tree', label: 'Reporting tree', icon: Network, permission: 'employees.view_tree' },
    ],
  },
  {
    label: 'HRMS',
    app: 'hrms',
    items: [
      { to: '/hrms', label: 'HRMS home', icon: Blocks, permission: 'hrms.view' },
      { to: '/hrms/calendar', label: 'Shift calendar', icon: CalendarDays, permission: 'work_schedule.view_own' },
      { to: '/hrms/shifts', label: 'Shifts', icon: Clock, permission: 'shifts.view' },
      {
        to: '/hrms/shift-assignments',
        label: 'Shift assignments',
        icon: UserCog,
        permission: 'shift_assignments.view',
      },
      { to: '/hrms/holidays', label: 'Holidays', icon: CalendarHeart, permission: 'holidays.manage' },
      { to: '/hrms/group', label: 'Group', icon: Network, permission: 'entities.view' },
      { to: '/hrms/entities', label: 'Entities', icon: Building2, permission: 'entities.view' },
      {
        to: '/hrms/organisation/locations',
        label: 'Organisation',
        icon: Building,
        permission: 'org_masters.view',
        also: ['/hrms/organisation'],
      },
      {
        to: '/hrms/requests',
        label: 'My requests',
        icon: Send,
        permission: 'hr_requests.submit_own',
      },
      { to: '/hrms/approvals', label: 'My approvals', icon: CheckCheck, permission: 'hr_requests.approve' },
      {
        to: '/hrms/request-register',
        label: 'Request register',
        icon: ClipboardList,
        permission: 'hr_requests.view_all',
      },
      {
        to: '/hrms/request-setup/types',
        label: 'Request setup',
        icon: Workflow,
        permission: 'approval_delegations.manage_own',
        also: ['/hrms/request-setup'],
      },
      { to: '/hrms/reports', label: 'HRMS reports', icon: FileSpreadsheet, permission: 'hrms.view' },
      {
        to: '/hrms/summary-reports',
        label: 'Summary reports',
        icon: FileText,
        permission: 'attendance_reports.view',
        also: ['/hrms/summary-reports'],
      },
      { to: '/hrms/people-report', label: 'People report', icon: Users, permission: 'employee_hr.view' },
      { to: '/hrms/alerts', label: 'Alerts', icon: BellRing, permission: 'alerts.view' },
      { to: '/hrms/import', label: 'Import', icon: FileSpreadsheet, permission: 'org_masters.manage' },
      {
        to: '/hrms/expiring-documents',
        label: 'Expiring documents',
        icon: FileClock,
        permission: 'employee_documents.view',
      },
    ],
  },
  {
    label: 'Attendance',
    app: 'hrms',
    wide: true,
    items: [
      { to: '/hrms/my-attendance', label: 'My attendance', icon: Timer, permission: 'attendance.view_own' },
      {
        to: '/hrms/my-reports',
        label: 'My attendance reports',
        icon: FileText,
        permission: 'attendance.view_own',
        also: ['/hrms/my-reports'],
      },
      { to: '/hrms/attendance', label: 'Attendance', icon: ClipboardList, permission: 'attendance.view_team' },
      {
        to: '/hrms/attendance/month',
        label: 'Attendance month',
        icon: CalendarRange,
        permission: 'attendance.view_team',
      },
      {
        to: '/hrms/attendance-import',
        label: 'Attendance import',
        icon: FileSpreadsheet,
        permission: 'attendance_imports.manage',
      },
      {
        to: '/hrms/attendance/approval',
        label: 'Month approval',
        icon: ShieldCheck,
        permission: 'attendance_months.approve',
      },
      {
        to: '/hrms/attendance/reports',
        label: 'Attendance reports',
        icon: FileBarChart,
        permission: 'attendance_reports.view',
      },
      {
        to: '/hrms/attendance/processing',
        label: 'Attendance processing',
        icon: Cog,
        permission: 'attendance.recalculate',
      },
      { to: '/hrms/biometric', label: 'Biometric devices', icon: Fingerprint, permission: 'biometric.view' },
      { to: '/hrms/biometric/health', label: 'Biometric health', icon: HeartPulse, permission: 'biometric.view' },
      {
        to: '/hrms/attendance-policies',
        label: 'Attendance policies',
        icon: Scale,
        permission: 'attendance_policies.view',
      },
    ],
  },
  {
    label: 'Leave',
    app: 'hrms',
    wide: true,
    items: [
      {
        to: '/hrms/my-leave',
        label: 'My leave',
        icon: Palmtree,
        permission: 'leave_balances.view_own',
        also: ['/hrms/leave/apply'],
      },
      {
        to: '/hrms/leave/approvals',
        label: 'Leave approvals',
        icon: CheckSquare,
        when: (me) =>
          ['leave_requests.approve', 'leave_requests.approve_all', 'leave_requests.view_team'].some((k) =>
            (me.permissions ?? []).includes(k),
          ),
        also: ['/hrms/leave/requests'],
      },
      {
        to: '/hrms/leave/calendar',
        label: 'Leave calendar',
        icon: CalendarSearch,
        when: (me) =>
          ['leave_requests.view_team', 'leave_requests.approve_all'].some((k) => (me.permissions ?? []).includes(k)),
      },
      {
        to: '/hrms/leave/reports',
        label: 'Leave reports',
        icon: FileBarChart2,
        when: (me) =>
          ['leave_balances.view_team', 'leave_requests.view_team', 'leave_requests.approve_all'].some((k) =>
            (me.permissions ?? []).includes(k),
          ),
      },
      { to: '/hrms/leave/balances', label: 'Leave balances', icon: Wallet, permission: 'leave_balances.view_team' },
      {
        to: '/hrms/leave/annual',
        label: 'Annual Paid Leave',
        icon: CalendarCheck,
        permission: 'leave_balances.adjust',
      },
      { to: '/hrms/leave/setup', label: 'Leave setup', icon: Settings2, permission: 'leave_setup.view' },
    ],
  },
  {
    label: 'Payroll',
    app: 'hrms',
    items: [
      { to: '/hrms/my-payroll', label: 'My payroll', icon: FileText, permission: 'payslips.view_own' },
      { to: '/hrms/payroll/runs', label: 'Payroll', icon: Calculator, permission: 'payroll_runs.view' },
      { to: '/hrms/payroll/salaries', label: 'Employee salaries', icon: Banknote, permission: 'salaries.view' },
      {
        to: '/hrms/payroll/entries',
        label: 'Penalties, adjustments, loans',
        icon: HandCoins,
        permission: 'payroll_entries.view',
      },
      {
        to: '/hrms/payroll/queries',
        label: 'Payroll queries',
        icon: MessageCircleQuestion,
        permission: 'payroll_queries.respond',
      },
      {
        to: '/hrms/payroll/settlements',
        label: 'Full and final settlement',
        icon: DoorOpen,
        permission: 'final_settlements.view',
      },
      { to: '/hrms/payroll/setup', label: 'Salary setup', icon: Layers, permission: 'payroll_setup.view' },
      { to: '/hrms/payroll/rules', label: 'Payroll rules', icon: Gavel, permission: 'payroll_setup.view' },
    ],
  },
  {
    label: 'Reports',
    app: 'tasks',
    items: [{ to: '/reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' }],
  },
  {
    label: 'Admin',
    wide: true,
    items: [
      // Settings are the daily-update, task and report rules: Task Operations only (Stage 18I).
      { to: '/admin/settings', label: 'Settings', icon: SlidersHorizontal, permission: 'settings.view', app: 'tasks' },
      {
        to: '/admin/work-calendar',
        label: 'Work calendar',
        icon: CalendarCog,
        permission: 'work_calendar.configure',
        app: 'tasks',
      },
      {
        to: '/admin/finished-days',
        label: 'Finished days',
        icon: CalendarCheck,
        permission: 'daily_reports.recalculate',
        app: 'tasks',
      },
      {
        to: '/admin/notifications/rules',
        label: 'Reminders',
        icon: BellRing,
        permission: 'notifications.configure_rules',
        app: 'tasks',
      },
      {
        to: '/admin/email',
        label: 'Email',
        icon: Mail,
        permission: 'email_settings.configure',
        also: ['/admin/notifications/deliveries'],
      },
      { to: '/admin/permissions', label: 'Permissions', icon: ShieldCheck, permission: 'access.view' },
      { to: '/admin/audit', label: 'Audit log', icon: ScrollText, permission: 'audit.view' },
      { to: '/admin/sessions', label: 'All sessions', icon: MonitorCog, permission: 'sessions.manage' },
      { to: '/system/status', label: 'System status', icon: Activity, permission: 'system.view_status' },
      { to: '/style-guide', label: 'Style guide', icon: Palette, permission: 'system.view_status' },
    ],
  },
];

/** The bell in the top bar. */
export const NOTIFICATIONS_ITEM = {
  to: '/notifications',
  label: 'Notifications',
  icon: Bell,
  permission: 'notifications.view_own',
};

/** The avatar menu ("My account"). */
export const ACCOUNT_ITEMS = [
  { to: '/me/profile', label: 'Profile', icon: UserRound },
  { to: '/me/password', label: 'Password', icon: KeyRound },
  // Optional for Admins (D-90); the page itself explains it to anyone else who opens it.
  { to: '/me/two-step', label: 'Two-step sign-in', icon: Smartphone, when: (me) => me.role.code === 'ADMIN' },
  { to: '/me/notifications', label: 'Email choices', icon: MailCheck, permission: 'notifications.view_own' },
  { to: '/me/sessions', label: 'Sessions', icon: MonitorSmartphone, permission: 'sessions.view_own' },
];

const allowed = (me, hasPermission) => (item) =>
  (!item.permission || hasPermission(item.permission)) && (!item.when || item.when(me));

/**
 * Everything this user may open: the menu groups (empty groups dropped), the bell and the account pages.
 * @returns {{ groups: { label: string, wide?: boolean, items: object[] }[], notifications: object | null,
 *             account: object[] }}
 */
export function visibleNav(me, hasPermission) {
  const can = allowed(me, hasPermission);
  return {
    groups: NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(can) })).filter(
      (group) => group.items.length > 0,
    ),
    notifications: can(NOTIFICATIONS_ITEM) ? NOTIFICATIONS_ITEM : null,
    account: ACCOUNT_ITEMS.filter(can),
  };
}

/** Does `path` (an item's address) cover `pathname`? "/tasks" covers "/tasks/42"; "/" only covers "/". */
const covers = (path, pathname) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);

/**
 * The menu item a page belongs to: the item whose address matches the longest part of the page address, so
 * sub-pages are highlighted too ("/employees/tree" → Reporting tree, "/employees/7" → Employees).
 * @param {string} pathname
 * @param {object[]} items  the items the user can see
 * @returns {object | null}
 */
export function activeItem(pathname, items) {
  let best = null;
  let bestLength = -1;
  for (const item of items) {
    for (const path of [item.to, ...(item.also ?? [])]) {
      if (covers(path, pathname) && path.length > bestLength) {
        best = item;
        bestLength = path.length;
      }
    }
  }
  return best;
}

/** The two workspaces an Admin can switch between in the header (Stage 18B). `short` is the phone label. */
export const APPS = [
  { value: 'tasks', label: 'Task Operations', short: 'Tasks' },
  { value: 'hrms', label: 'Attendance & HR', short: 'HR' },
];

/** The app a page belongs to: its own `app`, else its group's, else none (shared). */
export const appOf = (group, item) => item.app ?? group.app;

/** Does this person see pages of both apps? */
export const hasBothApps = (groups) => {
  const apps = new Set(groups.flatMap((group) => group.items.map((item) => appOf(group, item))));
  return apps.has('tasks') && apps.has('hrms');
};

/**
 * Only the pages of one app plus the shared ones (Home, People, the shared Admin pages); groups left empty are
 * dropped.
 */
export const groupsOfApp = (groups, app) =>
  groups
    .filter((group) => !group.app || group.app === app)
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.app || item.app === app) }))
    .filter((group) => group.items.length > 0);
