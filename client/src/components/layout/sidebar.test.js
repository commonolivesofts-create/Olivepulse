import { describe, expect, it } from 'vitest';
import { NAV_GROUPS, groupsOfApp, visibleNav } from './navItems.js';
import { SECTIONS, SECTION_OF, buildSidebar, sectionOf } from './sidebar.js';

const placed = SECTIONS.flatMap((section) => section.paths);
const pages = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.to));

describe('SECTIONS', () => {
  it('places every menu page exactly once, so the new sidebar loses no page', () => {
    expect([...placed].sort()).toEqual([...pages].sort());
    expect(new Set(placed).size).toBe(placed.length);
  });

  it('names the section of each page for the command palette', () => {
    expect(SECTION_OF.get('/hrms/my-leave')).toBe('My space');
    expect(SECTION_OF.get('/style-guide')).toBe('Administration');
  });
});

describe('buildSidebar', () => {
  const employee = {
    me: { role: { code: 'EMPLOYEE', dataScope: 'SELF' }, permissions: [] },
    hasPermission: (key) =>
      ['tasks.view', 'daily_reports.submit_own', 'notifications.view_own', 'attendance.view_own'].includes(key),
  };

  it('shows only sections with pages the person may open, each page a single link', () => {
    const nav = visibleNav(employee.me, employee.hasPermission);
    const sections = buildSidebar(nav.groups);
    expect(sections.map((s) => `${s.label}: ${s.items.map((i) => i.label).join(', ')}`)).toEqual([
      'Overview: Home',
      'My space: My attendance',
      'Work: Tasks, Daily updates',
    ]);
  });

  it('keeps each app to its own pages for Admins who switch apps', () => {
    const tasks = buildSidebar(groupsOfApp(NAV_GROUPS, 'tasks')).map((s) => s.key);
    const hrms = buildSidebar(groupsOfApp(NAV_GROUPS, 'hrms')).map((s) => s.key);
    expect(tasks).toEqual(['overview', 'work', 'people', 'reports', 'admin']);
    expect(hrms).not.toContain('work');
    expect(hrms).toContain('payroll');
  });

  it('finds the section of the current page', () => {
    const nav = visibleNav(employee.me, employee.hasPermission);
    const sections = buildSidebar(nav.groups);
    expect(sectionOf(sections, '/hrms/my-attendance')).toBe('mine');
    expect(sectionOf(sections, '/nowhere')).toBeNull();
    expect(sectionOf(sections, null)).toBeNull();
  });
});
