import { describe, expect, it } from 'vitest';
import { MODULES, buildModules, moduleOf, startOf } from './modules.js';
import { NAV_GROUPS, visibleNav } from './navItems.js';

const placed = MODULES.flatMap((module) => module.sections.flatMap((section) => section.paths));
const pages = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.to));

describe('MODULES', () => {
  it('places every menu page exactly once, so the new shell loses no page', () => {
    expect([...placed].sort()).toEqual([...pages].sort());
    expect(new Set(placed).size).toBe(placed.length);
  });
});

describe('buildModules', () => {
  const employee = {
    me: { role: { code: 'EMPLOYEE', dataScope: 'SELF' }, permissions: [] },
    hasPermission: (key) =>
      ['tasks.view', 'daily_reports.submit_own', 'notifications.view_own', 'attendance.view_own'].includes(key),
  };

  it('shows only modules with pages the person may open', () => {
    const nav = visibleNav(employee.me, employee.hasPermission);
    const { rail, account } = buildModules(nav.groups, nav.account, nav.notifications);
    expect(rail.map((m) => m.key)).toEqual(['home', 'work', 'time']);
    expect(rail.find((m) => m.key === 'time').sections.map((s) => s.label)).toEqual(['My time']);
    expect(account.sections[0].items[0].to).toBe('/notifications');
    expect(startOf(rail[1])).toBe('/tasks');
  });

  it('finds the module of the current page', () => {
    const nav = visibleNav(employee.me, employee.hasPermission);
    const { rail } = buildModules(nav.groups, nav.account, nav.notifications);
    expect(moduleOf(rail, '/hrms/my-attendance')?.key).toBe('time');
    expect(moduleOf(rail, '/nowhere')).toBeNull();
    expect(moduleOf(rail, null)).toBeNull();
  });
});
