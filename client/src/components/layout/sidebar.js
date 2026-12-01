/**
 * Stage 18B sidebar sections (Stage 18I: used by the top navigation's menus and the phone menu): one level of single links under clear section headings (no sub-menus). Pages, permissions and
 * `when` rules stay in navItems.js — this file only places them. A page appears only when the person may open it
 * (it comes from visibleNav), empty sections are dropped, and sidebar.test.js checks that every page of navItems.js
 * is placed exactly once.
 */
export const SECTIONS = [
  { key: 'overview', label: 'Overview', paths: ['/', '/hrms', '/hrms/alerts'] },
  {
    key: 'mine',
    label: 'My space',
    paths: [
      '/hrms/my-attendance',
      '/hrms/my-reports',
      '/hrms/calendar',
      '/hrms/my-leave',
      '/hrms/requests',
      '/hrms/my-payroll',
    ],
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
      '/hrms/leave/annual',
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

/**
 * The top navigation (Stage 18I): short menus, each holding one or more sections. A menu with one page is a plain
 * link; a menu with more opens a panel with a column per section.
 */
export const MENUS = [
  { key: 'home', label: 'Home', sections: ['overview'] },
  { key: 'mine', label: 'My space', sections: ['mine'] },
  { key: 'work', label: 'Work', sections: ['work'] },
  { key: 'people', label: 'People', sections: ['people', 'organisation'] },
  { key: 'time', label: 'Attendance', sections: ['attendance', 'shifts'] },
  { key: 'leave', label: 'Leave', sections: ['approvals'] },
  { key: 'payroll', label: 'Payroll', sections: ['payroll'] },
  { key: 'reports', label: 'Reports', sections: ['reports'] },
  { key: 'admin', label: 'Admin', sections: ['setup', 'admin'] },
];

/**
 * The menus this person sees, built from their sidebar sections (buildSidebar), empty menus dropped.
 * @param {{ key: string, label: string, items: object[] }[]} sections
 * @returns {{ key: string, label: string, sections: object[], items: object[] }[]}
 */
export function buildMenus(sections) {
  const byKey = new Map(sections.map((section) => [section.key, section]));
  return MENUS.map((menu) => {
    const own = menu.sections.map((key) => byKey.get(key)).filter(Boolean);
    return { key: menu.key, label: menu.label, sections: own, items: own.flatMap((section) => section.items) };
  }).filter((menu) => menu.items.length > 0);
}

/** The key of the menu holding the current page, or null. */
export function menuOf(menus, activePath) {
  if (!activePath) return null;
  return menus.find((menu) => menu.items.some((item) => item.to === activePath))?.key ?? null;
}
