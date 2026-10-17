import { expect, test } from '@playwright/test';
import { PASSWORD } from '../support/env.js';
import { company, signIn, welcome } from '../support/helpers.js';
import { codeForStep, stepAt } from '../../server/src/services/totp.js';

/** Two-step sign-in for Admins (5D-1): turn it on, then sign in with a code; a wrong code is refused. */
test('an Admin turns on two-step sign-in and signs in with a code', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.mfaAdmin.email);
  await welcome(page);
  await page.goto('/me/two-step');
  await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
  await page.getByRole('dialog').getByLabel('Your password').fill(PASSWORD);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Confirm/ })
    .click();
  await expect(page.getByAltText(/QR code/)).toBeVisible();
  const secret = (
    await page
      .locator('main span')
      .filter({ hasText: /^([A-Z2-7]{4} ){3,}/ })
      .first()
      .innerText()
  ).replace(/\s/g, '');
  await page.getByLabel('Code from the app').fill(codeForStep(secret, stepAt()));
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(page.getByText('Save your recovery codes')).toBeVisible();
  await page.getByLabel('I have saved these codes').check();
  await page.getByRole('button', { name: 'Done' }).click();

  // Sign in again (signIn starts from a signed-out browser).
  await signIn(page, people.mfaAdmin.email);
  await expect(page.getByRole('heading', { name: 'Two-step sign-in' })).toBeVisible();
  await page.getByLabel('Code', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('This code is not correct')).toBeVisible();
  // The next step's code (the set-up already used the current one; a code never works twice).
  await page.getByLabel('Code', { exact: true }).fill(codeForStep(secret, stepAt() + 1));
  await page.getByRole('button', { name: 'Continue' }).click();
  await welcome(page);
});
