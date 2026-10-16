import {
  Activity,
  FolderKanban,
  House,
  KeyRound,
  ListChecks,
  MonitorCog,
  MonitorSmartphone,
  Network,
  Palette,
  ScrollText,
  ShieldCheck,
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
      { to: '/employees', label: 'Employees', icon: Users, permission: 'employees.view', when: seesOthers, end: true },
      { to: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects.view' },
      { to: '/employees/tree', label: 'Reporting tree', icon: Network, permission: 'employees.view_tree' },
    ],
  },
  {
    label: 'Administration',
    items: [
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
