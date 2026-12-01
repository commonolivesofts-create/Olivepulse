import { describe, expect, it } from 'vitest';
import { activeItem, visibleNav } from './navItems.js';

const ADMIN_PERMISSIONS = [
  'tasks.view',
  'daily_reports.submit_own',
  'projects.view',
  'employees.view',
  'employees.view_tree',
  'reports.view',
  'notifications.view_own',
  'settings.view',
  'work_calendar.configure',
  'daily_reports.recalculate',
  'notifications.configure_rules',
  'email_settings.configure',
  'access.view',
  'audit.view',
  'sessions.manage',
  'system.view_status',
  'sessions.view_own',
];
const person = (code, dataScope, permissions) => ({
  me: { role: { code, dataScope } },
  hasPermission: (key) => permissions.includes(key),
});

const labels = (nav) => nav.groups.map((group) => `${group.label}: ${group.items.map((i) => i.label).join(', ')}`);

describe('visibleNav', () => {
  it('gives an Admin every group, with Admin pages and two-step sign-in', () => {
    const { me, hasPermission } = person('ADMIN', 'ALL', ADMIN_PERMISSIONS);
    const nav = visibleNav(me, hasPermission);
    expect(labels(nav)).toEqual([
      'Home: Home',
      'Work: Tasks, Daily updates, Projects',
      'People: Employees, Reporting tree',
      'Reports: Reports',
      'Admin: Settings, Work calendar, Finished days, Reminders, Email, Permissions, Audit log, All sessions, System status, Style guide',
    ]);
    expect(nav.notifications?.to).toBe('/notifications');
    expect(nav.account.map((i) => i.label)).toEqual([
      'Profile',
      'Password',
      'Two-step sign-in',
      'Email choices',
      'Sessions',
    ]);
  });

  it('leaves out what an Employee cannot open: no People list, no Admin, no two-step sign-in', () => {
    const { me, hasPermission } = person('EMPLOYEE', 'SELF', [
      'tasks.view',
      'daily_reports.submit_own',
      'projects.view',
      'employees.view',
      'reports.view',
      'notifications.view_own',
      'sessions.view_own',
    ]);
    const nav = visibleNav(me, hasPermission);
    expect(labels(nav)).toEqual(['Home: Home', 'Work: Tasks, Daily updates, Projects', 'Reports: Reports']);
    expect(nav.account.map((i) => i.label)).not.toContain('Two-step sign-in');
  });

  it('has no bell without the notifications permission', () => {
    const { me, hasPermission } = person('EMPLOYEE', 'SELF', ['tasks.view']);
    expect(visibleNav(me, hasPermission).notifications).toBeNull();
  });
});

describe('activeItem', () => {
  const { me, hasPermission } = person('ADMIN', 'ALL', ADMIN_PERMISSIONS);
  const nav = visibleNav(me, hasPermission);
  const all = [...nav.groups.flatMap((g) => g.items), nav.notifications, ...nav.account];
  const active = (path) => activeItem(path, all)?.label ?? null;

  it('highlights the page and its sub-pages', () => {
    expect(active('/')).toBe('Home');
    expect(active('/tasks')).toBe('Tasks');
    expect(active('/tasks/42/edit')).toBe('Tasks');
    expect(active('/daily-updates/team/period')).toBe('Daily updates');
    expect(active('/projects/3/tasks')).toBe('Projects');
    expect(active('/reports/team-capacity')).toBe('Reports');
    expect(active('/me/two-step')).toBe('Two-step sign-in');
  });

  it('prefers the longest match', () => {
    expect(active('/employees/7')).toBe('Employees');
    expect(active('/employees/tree')).toBe('Reporting tree');
  });

  it('uses `also` for pages that are not in the menu', () => {
    expect(active('/admin/notifications/deliveries')).toBe('Email');
  });

  it('does not match a page that only starts with the same letters, or an unknown page', () => {
    expect(active('/tasksx')).toBeNull();
    expect(active('/nowhere')).toBeNull();
  });
});

describe('app switch (Tasks | HRMS)', () => {
  it('splits the groups into the Tasks app and the HRMS app; Home, People and Admin stay in both', async () => {
    const { NAV_GROUPS, groupsOfApp, hasBothApps } = await import('./navItems.js');
    expect(hasBothApps(NAV_GROUPS)).toBe(true);
    expect(groupsOfApp(NAV_GROUPS, 'tasks').map((g) => g.label)).toEqual([
      'Home',
      'Work',
      'People',
      'Reports',
      'Admin',
    ]);
    expect(groupsOfApp(NAV_GROUPS, 'hrms').map((g) => g.label)).toEqual([
      'Home',
      'People',
      'HRMS',
      'Attendance',
      'Leave',
      'Payroll',
      'Admin',
    ]);
    expect(hasBothApps(groupsOfApp(NAV_GROUPS, 'tasks'))).toBe(false);
  });
});

describe('app switch keeps each workspace to its own pages (Stage 18E)', () => {
  it('hides the daily-update admin pages in Attendance & HR, keeps the shared ones', async () => {
    const { NAV_GROUPS, groupsOfApp } = await import('./navItems.js');
    const pages = (app) => groupsOfApp(NAV_GROUPS, app).flatMap((g) => g.items.map((i) => i.label));
    const hr = pages('hrms');
    expect(hr).not.toContain('Work calendar');
    expect(hr).not.toContain('Finished days');
    expect(hr).not.toContain('Reminders');
    expect(hr).not.toContain('Tasks');
    expect(hr).not.toContain('Settings'); // daily-update, task and report rules (Stage 18I)
    expect(hr).toEqual(expect.arrayContaining(['Home', 'Employees', 'Permissions', 'Audit log', 'My attendance']));
    const tasks = pages('tasks');
    expect(tasks).toContain('Work calendar');
    expect(tasks).toContain('Settings');
    expect(tasks).not.toContain('My attendance');
  });
});
