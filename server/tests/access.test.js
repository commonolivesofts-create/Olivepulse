import { beforeEach, describe, expect, it } from 'vitest';
import { requirePermission } from '../src/middleware/authenticate.js';
import { getEmployeeScope, getSelfAndDescendantIds, isInScope } from '../src/services/scope.service.js';
import { checkPasswordPolicy } from '../src/services/password.service.js';
import { createPerson, resetData } from './helpers.js';

describe('reporting-tree scope (recursive CTE)', () => {
  beforeEach(resetData);

  it('returns a manager, their direct and indirect reports, and nobody else', async () => {
    const ceo = await createPerson({ role: 'ADMIN' });
    const manager = await createPerson({ role: 'MANAGER', managerEmployeeId: ceo.employee.id });
    const direct = await createPerson({ managerEmployeeId: manager.employee.id });
    const subManager = await createPerson({ role: 'MANAGER', managerEmployeeId: manager.employee.id });
    const indirect = await createPerson({ managerEmployeeId: subManager.employee.id });
    const peerManager = await createPerson({ role: 'MANAGER', managerEmployeeId: ceo.employee.id });
    const peerReport = await createPerson({ managerEmployeeId: peerManager.employee.id });

    const ids = await getSelfAndDescendantIds(manager.employee.id);
    const expected = [manager, direct, subManager, indirect].map((p) => Number(p.employee.id));
    expect(ids.sort()).toEqual(expected.sort());
    expect(ids).not.toContain(Number(ceo.employee.id));
    expect(ids).not.toContain(Number(peerManager.employee.id));
    expect(ids).not.toContain(Number(peerReport.employee.id));
  });

  it('maps each role to its data scope', async () => {
    const boss = await createPerson({ role: 'MANAGER' });
    const report = await createPerson({ managerEmployeeId: boss.employee.id });
    const outsider = await createPerson();

    const managerScope = await getEmployeeScope({
      employee: boss.employee,
      role: { dataScope: 'SELF_AND_DESCENDANTS' },
    });
    expect(isInScope(managerScope, report.employee.id)).toBe(true);
    expect(isInScope(managerScope, outsider.employee.id)).toBe(false);

    const selfScope = await getEmployeeScope({ employee: report.employee, role: { dataScope: 'SELF' } });
    expect(isInScope(selfScope, report.employee.id)).toBe(true);
    expect(isInScope(selfScope, boss.employee.id)).toBe(false);

    expect(isInScope(await getEmployeeScope({ employee: report.employee, role: { dataScope: 'ALL' } }), 999)).toBe(
      true,
    );
  });
});

describe('requirePermission', () => {
  const run = (auth, ...keys) =>
    new Promise((resolve) => {
      const req = { auth, log: { warn() {} } };
      requirePermission(...keys)(req, {}, (error) => resolve(error));
    });

  it('allows a user who has the permission', async () => {
    expect(await run({ permissions: new Set(['employees.view']) }, 'employees.view')).toBeUndefined();
  });

  it('returns 403 when a permission is missing and 401 when signed out', async () => {
    const forbidden = await run({ permissions: new Set(['employees.view']) }, 'employees.create');
    expect(forbidden.statusCode).toBe(403);
    expect((await run(undefined, 'employees.view')).statusCode).toBe(401);
  });
});

describe('password policy (D-19)', () => {
  it('accepts a long, uncommon passphrase', () => {
    expect(checkPasswordPolicy('Correct-Horse-Battery-42', { email: 'sam@example.com' })).toEqual([]);
  });

  it('rejects short, common, repeated and email-based passwords', () => {
    expect(checkPasswordPolicy('short1')).toHaveLength(1);
    expect(checkPasswordPolicy('Password1234')).toContain(
      'This password is too common. Choose something less predictable.',
    );
    expect(checkPasswordPolicy('aaaaaaaaaaaaaa')).toContain('Do not repeat a single character.');
    expect(checkPasswordPolicy('samantha-2026-pass', { email: 'samantha@example.com' })).toContain(
      'Do not use your email address in your password.',
    );
  });
});
