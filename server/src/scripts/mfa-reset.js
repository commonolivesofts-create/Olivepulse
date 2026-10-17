/**
 * Emergency: remove two-step sign-in from one account (5D-1) — for the case where the only Admin lost both
 * their phone and their recovery codes, so no other Admin can remove it in the app. Run inside server/, on
 * the server itself (there is no web page or API for this):
 *   npm run mfa:reset -- --email ada@example.com
 *
 * It shows who the account belongs to and asks you to type the email again to confirm. The removal is
 * recorded in the audit log and the person gets an email. Their password is not changed.
 */
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { sequelize, Employee, User, UserMfa } from '../database/models/index.js';
import { removeFor } from '../modules/auth/mfa.service.js';

export class MfaResetError extends Error {}

/** Finds the account and says whether it uses two-step sign-in. Exported for tests. */
export async function findAccount(email) {
  const user = await User.findOne({
    where: {
      email: String(email ?? '')
        .trim()
        .toLowerCase(),
    },
    include: [{ model: Employee, as: 'employee' }],
  });
  if (!user) throw new MfaResetError(`No account uses the email ${email}.`);
  const mfa = await UserMfa.findByPk(user.id, { attributes: ['enabledAt'] });
  return { user, enabled: Boolean(mfa?.enabledAt), started: Boolean(mfa && !mfa.enabledAt) };
}

/** Removes it (after the confirmation in main). Exported for tests. */
export async function resetMfa(email) {
  const { user, enabled, started } = await findAccount(email);
  if (!enabled && !started) throw new MfaResetError(`${user.email} does not use two-step sign-in.`);
  await removeFor(user.id, { command: true });
  return { email: user.email, name: user.employee.displayName };
}

/**
 * Asks one question. The input is opened only for the question, so an answer typed (or piped) before it is
 * asked waits in the input instead of being lost.
 */
async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

async function main() {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  try {
    console.log('\nRemove two-step sign-in from an account (emergency)\n');
    const email = values.email ?? (await ask('Email of the account: '));
    const { user, enabled, started } = await findAccount(email);
    if (!enabled && !started) throw new MfaResetError(`${user.email} does not use two-step sign-in.`);

    console.log(`\nAccount:  ${user.employee.displayName} (${user.employee.employeeCode}), ${user.email}`);
    console.log(`Status:   ${enabled ? 'two-step sign-in is on' : 'set-up started but not finished'}`);
    console.log('\nThey will sign in with their password only, until they turn it on again.');
    console.log('This is recorded in the audit log, and they will get an email.\n');
    const typed = await ask('Type the email again to confirm: ');
    if (typed.trim().toLowerCase() !== user.email) {
      console.log('\nThe email does not match. Nothing was changed.\n');
      process.exitCode = 1;
      return;
    }
    await resetMfa(user.email);
    console.log(`\nDone: two-step sign-in removed from ${user.email}.\n`);
  } catch (error) {
    if (error instanceof MfaResetError) console.error(`\n${error.message}\n`);
    else if (error.original?.code === 'ER_NO_SUCH_TABLE') console.error('\nRun "npm run db:migrate" first.\n');
    else console.error('\nUnexpected error:', error.message, '\n');
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

if (import.meta.main) {
  await main();
}
