/**
 * Stage 18B sidebar: one level of single links under clear section headings (no sub-menus). Pages, permissions and
 * `when` rules stay in navItems.js — this file only places them. A page appears only when the person may open it
 * (it comes from visibleNav), empty sections are dropped, and sidebar.test.js checks that every page of navItems.js
 * is placed exactly once.
 */
export const SECTIONS = [
  { key: 'overview', label: 'Overview', paths: ['/', '/hrms', '/hrms/alerts'] },
  {
    key: 'mine',
    label: 'My space',
    paths: ['/hrms/my-attendance', '/hrms/calendar', '/hrms/my-leave', '/hrms/requests', '/hrms/my-payroll'],
  },
  { key: 'work', label: 'Work', paths: ['/tasks', '/daily-updates', '/projects'] },
  {
    key: 'people',
    label: 'People',
    paths: ['/employees', '/employees/tree', '/hrms/expiring-documents', '/hrms/import'],
  },
  {
    key: 'attendance',
    label: 'Attendance',
    paths: [
      '/hrms/attendance',
      '/hrms/attendance/month',
      '/hrms/attendance/approval',
      '/hrms/attendance/processing',
      '/hrms/attendance-import',
    ],
  },
  {
    key: 'shifts',
    label: 'Shifts & devices',
    paths: [
      '/hrms/shifts',
      '/hrms/shift-assignments',
      '/hrms/holidays',
      '/hrms/attendance-policies',
      '/hrms/biometric',
      '/hrms/biometric/health',
    ],
  },
  {
    key: 'approvals',
    label: 'Leave & approvals',
    paths: [
      '/hrms/leave/approvals',
      '/hrms/approvals',
      '/hrms/leave/calendar',
      '/hrms/leave/balances',
      '/hrms/request-register',
    ],
  },
  {
    key: 'payroll',
    label: 'Payroll',
    paths: [
      '/hrms/payroll/runs',
      '/hrms/payroll/salaries',
      '/hrms/payroll/entries',
      '/hrms/payroll/queries',
      '/hrms/payroll/settlements',
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    paths: [
      '/reports',
      '/hrms/reports',
      '/hrms/summary-reports',
      '/hrms/attendance/reports',
      '/hrms/leave/reports',
      '/hrms/people-report',
    ],
  },
  {
    key: 'organisation',
    label: 'Organisation',
    paths: ['/hrms/group', '/hrms/entities', '/hrms/organisation/locations'],
  },
  {
    key: 'setup',
    label: 'Setup',
    paths: ['/hrms/leave/setup', '/hrms/request-setup/types', '/hrms/payroll/setup', '/hrms/payroll/rules'],
  },
  {
    key: 'admin',
    label: 'Administration',
    paths: [
      '/admin/settings',
      '/admin/work-calendar',
      '/admin/finished-days',
      '/admin/notifications/rules',
      '/admin/email',
      '/admin/permissions',
      '/admin/audit',
      '/admin/sessions',
      '/system/status',
      '/style-guide',
    ],
  },
];

/**
 * The sidebar sections this person sees, each with the items they may open, in SECTIONS order.
 * @param {object[]} groups  visible menu groups (already limited to the current app for Admins with both apps)
 * @returns {{ key: string, label: string, items: object[] }[]}
 */
export function buildSidebar(groups) {
  const byPath = new Map(groups.flatMap((group) => group.items).map((item) => [item.to, item]));
  return SECTIONS.map((section) => ({
    key: section.key,
    label: section.label,
    items: section.paths.map((path) => byPath.get(path)).filter(Boolean),
  })).filter((section) => section.items.length > 0);
}

/** The sidebar section label of every placed page (the command palette shows it next to each result). */
export const SECTION_OF = new Map(SECTIONS.flatMap((section) => section.paths.map((path) => [path, section.label])));

/** The key of the section holding the current page, or null. */
export function sectionOf(sections, activePath) {
  if (!activePath) return null;
  return sections.find((section) => section.items.some((item) => item.to === activePath))?.key ?? null;
}
