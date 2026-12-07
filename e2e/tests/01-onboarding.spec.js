import { expect, test } from '@playwright/test';
import { PASSWORD } from '../support/env.js';
import { company, latestEmail, signIn, welcome, nativeSelect } from '../support/helpers.js';

/**
 * Master prompt acceptance 1 (AC-01, AC-08): the Admin creates an employee with a login invitation, a manager
 * and a reporting-policy override; the employee activates the account securely and sees their own menu.
 */
test('Admin creates an employee who activates the invitation and signs in', async ({ page, browser }) => {
  const { people } = company();
  const email = `new.hire.${Date.now()}@example.com`;
  await signIn(page, people.admin.email);
  await welcome(page);

  await page.goto('/employees/new');
  await page.getByLabel('First name').fill('Nora');
  await page.getByLabel('Last name').fill('Newhire');
  await page.getByLabel('Work email').fill(email);
  const manager = nativeSelect(page.getByLabel('Reporting manager'));
  const option = (await manager.locator('option').allInnerTexts()).find((text) =>
    text.startsWith(`${people.manager.name} ·`),
  );
  await manager.selectOption({ label: option }, { force: true });
  await page.getByRole('radio', { name: /Exempt/ }).check();
  await page.getByRole('button', { name: 'Create and send invitation' }).click();
  await expect(page.getByRole('heading', { name: 'Nora Newhire' })).toBeVisible();
  await expect(page.getByText('Exempt').first()).toBeVisible();

  // The invitation email has a one-time link; no password is ever emailed (AC-01).
  const mail = latestEmail(email);
  expect(mail).not.toMatch(/password:/i);
  const link = mail.match(/http:\/\/localhost:\d+\/activate\?token=[A-Za-z0-9_-]+/)[0];

  const employee = await (await browser.newContext()).newPage();
  await employee.goto(link);
  await employee.getByLabel('New password').fill(PASSWORD);
  await employee.getByLabel('Confirm password').fill(PASSWORD);
  await employee.getByRole('button', { name: 'Activate account' }).click();
  await expect(employee.getByText('Your password is set')).toBeVisible();
  // The link works only once.
  await employee.goto(link);
  await employee.getByLabel('New password').fill(PASSWORD);
  await employee.getByLabel('Confirm password').fill(PASSWORD);
  await employee.getByRole('button', { name: 'Activate account' }).click();
  await expect(employee.getByText(/invalid or has expired|already been used/)).toBeVisible();

  await signIn(employee, email);
  await welcome(employee);
  // An employee's top menus (Stage 19/20): their own work under Work, no Admin menu.
  const sidebar = employee.getByRole('navigation', { name: 'Main' });
  await sidebar.getByRole('button', { name: 'Work' }).click();
  await sidebar.getByRole('link', { name: 'Tasks', exact: true }).click();
  // /tasks opens the person's own list (/tasks/mine).
  await expect(employee).toHaveURL(/\/tasks(\/mine)?$/);
  await expect(sidebar.getByRole('button', { name: 'Admin' })).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Settings', exact: true })).toHaveCount(0);
});
