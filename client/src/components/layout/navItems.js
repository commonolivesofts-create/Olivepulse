import {
  Activity,
  BarChart3,
  Bell,
  BellRing,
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
} from 'lucide-react';

/** People whose role only lets them see themselves get their own profile instead of an employee list. */
const seesOthers = (me) => me.role.dataScope !== 'SELF';

/**
 * Sidebar navigation. Items with `permission` are shown only to users who have it; `when` adds extra conditions.
 * Features are added here in the stage that builds them — no links to unbuilt pages (decision D-11).
 */
export const NAV_SECTIONS = [
  {
    label: null,
    items: [
      { to: '/', label: 'Home', icon: House, end: true },
      { to: '/tasks', label: 'Tasks', icon: ListChecks, permission: 'tasks.view' },
      { to: '/daily-updates', label: 'Daily updates', icon: NotebookPen, permission: 'daily_reports.submit_own' },
      { to: '/employees', label: 'Employees', icon: Users, permission: 'employees.view', when: seesOthers, end: true },
      { to: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects.view' },
      { to: '/employees/tree', label: 'Reporting tree', icon: Network, permission: 'employees.view_tree' },
      { to: '/reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' },
      { to: '/notifications', label: 'Notifications', icon: Bell, permission: 'notifications.view_own' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/settings', label: 'Settings', icon: SlidersHorizontal, permission: 'settings.view' },
      { to: '/admin/work-calendar', label: 'Work calendar', icon: CalendarCog, permission: 'work_calendar.configure' },
      {
        to: '/admin/finished-days',
        label: 'Finished days',
        icon: CalendarCheck,
        permission: 'daily_reports.recalculate',
      },
      {
        to: '/admin/notifications/rules',
        label: 'Reminders',
        icon: BellRing,
        permission: 'notifications.configure_rules',
      },
      { to: '/admin/email', label: 'Email', icon: Mail, permission: 'email_settings.configure' },
      { to: '/admin/permissions', label: 'Permissions', icon: ShieldCheck, permission: 'access.view' },
      { to: '/admin/audit', label: 'Audit log', icon: ScrollText, permission: 'audit.view' },
      { to: '/admin/sessions', label: 'All sessions', icon: MonitorCog, permission: 'sessions.manage' },
      { to: '/system/status', label: 'System status', icon: Activity, permission: 'system.view_status' },
      { to: '/style-guide', label: 'Style guide', icon: Palette, permission: 'system.view_status' },
    ],
  },
  {
    label: 'My account',
    items: [
      { to: '/me/profile', label: 'Profile', icon: UserRound },
      { to: '/me/password', label: 'Password', icon: KeyRound },
      // Optional for Admins (D-90); the page itself explains it to anyone else who opens it.
      { to: '/me/two-step', label: 'Two-step sign-in', icon: Smartphone, when: (me) => me.role.code === 'ADMIN' },
      { to: '/me/notifications', label: 'Email choices', icon: MailCheck, permission: 'notifications.view_own' },
      { to: '/me/sessions', label: 'Sessions', icon: MonitorSmartphone, permission: 'sessions.view_own' },
    ],
  },
];

/** The sections and items this user may see; empty sections are dropped. */
export function visibleSections(me, hasPermission) {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => (!item.permission || hasPermission(item.permission)) && (!item.when || item.when(me)),
    ),
  })).filter((section) => section.items.length > 0);
}
