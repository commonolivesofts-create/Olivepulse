import { BarChart3, Clock, House, ListChecks, Palmtree, Settings2, UserRound, Users, Wallet } from 'lucide-react';

/**
 * Grove shell (Stage 16B): which module of the rail, and which section of its sub-menu, each page belongs to.
 * Pages, permissions and `when` rules stay in navItems.js — this file only places them. A page appears only when the
 * person may open it (it comes from visibleNav), empty sections and modules are dropped, and modules.test.js checks
 * that every page of navItems.js is placed exactly once.
 */
export const MODULES = [
  {
    key: 'home',
    label: 'Home',
    icon: House,
    sections: [{ label: 'Overview', paths: ['/', '/hrms', '/hrms/alerts'] }],
  },
  {
    key: 'work',
    label: 'Work',
    icon: ListChecks,
    sections: [{ label: 'Work', paths: ['/tasks', '/daily-updates', '/projects'] }],
  },
  {
    key: 'people',
    label: 'People',
    icon: Users,
    sections: [
      { label: 'Directory', paths: ['/employees', '/employees/tree'] },
      { label: 'Records', paths: ['/hrms/expiring-documents', '/hrms/import'] },
      { label: 'Organisation', paths: ['/hrms/group', '/hrms/entities', '/hrms/organisation/locations'] },
    ],
  },
  {
    key: 'time',
    label: 'Time',
    icon: Clock,
    sections: [
      { label: 'My time', paths: ['/hrms/my-attendance', '/hrms/calendar'] },
      {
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
        label: 'Shifts and rules',
        paths: ['/hrms/shifts', '/hrms/shift-assignments', '/hrms/holidays', '/hrms/attendance-policies'],
      },
      { label: 'Devices', paths: ['/hrms/biometric', '/hrms/biometric/health'] },
    ],
  },
  {
    key: 'leave',
    label: 'Leave and requests',
    short: 'Leave',
    icon: Palmtree,
    sections: [
      { label: 'Mine', paths: ['/hrms/my-leave', '/hrms/requests'] },
      {
        label: 'Team',
        paths: [
          '/hrms/leave/approvals',
          '/hrms/approvals',
          '/hrms/leave/calendar',
          '/hrms/leave/balances',
          '/hrms/request-register',
        ],
      },
      { label: 'Setup', paths: ['/hrms/leave/setup', '/hrms/request-setup/types'] },
    ],
  },
  {
    key: 'payroll',
    label: 'Payroll',
    icon: Wallet,
    sections: [
      { label: 'Mine', paths: ['/hrms/my-payroll'] },
      {
        label: 'Payroll',
        paths: [
          '/hrms/payroll/runs',
          '/hrms/payroll/salaries',
          '/hrms/payroll/entries',
          '/hrms/payroll/queries',
          '/hrms/payroll/settlements',
        ],
      },
      { label: 'Setup', paths: ['/hrms/payroll/setup', '/hrms/payroll/rules'] },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: BarChart3,
    sections: [
      { label: 'Work', paths: ['/reports'] },
      {
        label: 'HR',
        paths: [
          '/hrms/reports',
          '/hrms/summary-reports',
          '/hrms/attendance/reports',
          '/hrms/leave/reports',
          '/hrms/people-report',
        ],
      },
    ],
  },
  {
    key: 'admin',
    label: 'Admin',
    icon: Settings2,
    sections: [
      {
        label: 'Organisation rules',
        paths: ['/admin/settings', '/admin/work-calendar', '/admin/finished-days'],
      },
      { label: 'Messages', paths: ['/admin/notifications/rules', '/admin/email'] },
      { label: 'Security', paths: ['/admin/permissions', '/admin/audit', '/admin/sessions'] },
      { label: 'System', paths: ['/system/status', '/style-guide'] },
    ],
  },
];

/** The sub-menu shown on the account pages and Notifications, which have no module in the rail. */
const ACCOUNT_MODULE = { key: 'me', label: 'My account', short: 'Account', icon: UserRound };

/**
 * The modules this person sees, each with its sections holding the items they may open.
 * @param {object[]} groups  visible menu groups (already limited to the current app for Admins with both apps)
 * @param {object[]} account  visible account items
 * @param {object | null} notifications  the Notifications item when allowed
 * @returns {{ rail: object[], account: object }}  `rail` the modules for the rail; `account` the My account module
 */
export function buildModules(groups, account, notifications) {
  const byPath = new Map(groups.flatMap((group) => group.items).map((item) => [item.to, item]));
  const rail = MODULES.map((module) => ({
    ...module,
    sections: module.sections
      .map((section) => ({
        label: section.label,
        items: section.paths.map((path) => byPath.get(path)).filter(Boolean),
      }))
      .filter((section) => section.items.length > 0),
  })).filter((module) => module.sections.length > 0);
  const accountModule = {
    ...ACCOUNT_MODULE,
    sections: [
      ...(notifications ? [{ label: 'Inbox', items: [notifications] }] : []),
      { label: 'Settings', items: account },
    ].filter((section) => section.items.length > 0),
  };
  return { rail, account: accountModule };
}

/** The module holding the current page (`activePath` from useNav), or null. */
export function moduleOf(modules, activePath) {
  if (!activePath) return null;
  return modules.find((module) => module.sections.some((s) => s.items.some((i) => i.to === activePath))) ?? null;
}

/** Where a rail button goes: the first page of the module. */
export const startOf = (module) => module.sections[0].items[0].to;
