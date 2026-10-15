/**
 * First-Admin bootstrap (decision D-13). Run inside server/:
 *   npm run admin:create
 *   npm run admin:create -- --first-name Ada --last-name Lovelace --email ada@example.com
 *   npm run admin:create -- --force      (recovery: allowed even when an active Admin exists)
 *
 * Creates an Admin employee + user in one transaction and prints a one-time activation link
 * where the new Admin chooses their own password. No password is ever set or printed here.
 */
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { QueryTypes } from 'sequelize';
import { z } from 'zod';
import { env } from '../config/env.js';
import { sequelize, Employee, User, Role, UserRole, EmailVerificationToken } from '../database/models/index.js';
import { nextEmployeeCode } from '../modules/employees/employeeCode.js';
import { recordAudit } from '../services/audit.service.js';
import { generateToken, hashToken } from '../services/token.service.js';

// Fixed by decision D-13. Employee invitations use INVITE_TTL_HOURS instead.
const ADMIN_LINK_TTL_HOURS = 24;

const inputSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
});

export class CreateAdminError extends Error {}

/** Counts Admin accounts that can still be used (active or waiting for activation). */
async function countUsableAdmins() {
  const [row] = await sequelize.query(
    `SELECT COUNT(*) AS total
     FROM users u
     JOIN employees e ON e.id = u.employee_id AND e.status = 'ACTIVE'
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id AND r.code = 'ADMIN'
     WHERE u.status IN ('ACTIVE', 'INVITED')`,
    { type: QueryTypes.SELECT },
  );
  return Number(row.total);
}

/**
 * Creates the Admin. Exported for tests; the command-line wrapper is at the bottom.
 * @param {{ firstName: string, lastName: string, email: string, force?: boolean }} input
 * @returns {Promise<{ employeeCode: string, email: string, activationUrl: string, expiresAt: Date }>}
 */
export async function createAdmin({ force = false, ...input }) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    throw new CreateAdminError(parsed.error.issues.map((issue) => issue.message).join('; '));
  }
  const { firstName, lastName, email } = parsed.data;

  const adminRole = await Role.findOne({ where: { code: 'ADMIN' } });
  if (!adminRole) throw new CreateAdminError('The ADMIN role is missing. Run "npm run db:seed" first.');

  if (!force && (await countUsableAdmins()) > 0) {
    throw new CreateAdminError(
      'An Admin account already exists. Use "npm run admin:create -- --force" only to recover from a lock-out.',
    );
  }
  if (await User.findOne({ where: { email } })) {
    throw new CreateAdminError(`A user with the email ${email} already exists.`);
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + ADMIN_LINK_TTL_HOURS * 60 * 60 * 1000);

  const employeeCode = await sequelize.transaction(async (transaction) => {
    const code = await nextEmployeeCode({ transaction });
    const employee = await Employee.create(
      { employeeCode: code, firstName, lastName, displayName: `${firstName} ${lastName}`, status: 'ACTIVE' },
      { transaction },
    );
    const user = await User.create({ employeeId: employee.id, email, status: 'INVITED' }, { transaction });
    await UserRole.create({ userId: user.id, roleId: adminRole.id }, { transaction });
    await EmailVerificationToken.create({ userId: user.id, tokenHash: hashToken(token), expiresAt }, { transaction });
    await recordAudit(
      {
        actorUserId: null,
        action: 'ADMIN_BOOTSTRAPPED',
        resourceType: 'user',
        resourceId: user.id,
        newValue: { employeeCode: code, email, role: 'ADMIN', forced: force },
        reason: 'Created with npm run admin:create',
      },
      transaction,
    );
    return code;
  });

  return { employeeCode, email, activationUrl: `${env.appUrl}/activate?token=${token}`, expiresAt };
}

async function promptMissing(values) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    values.firstName ??= await rl.question('First name: ');
    values.lastName ??= await rl.question('Last name: ');
    values.email ??= await rl.question('Email: ');
  } finally {
    rl.close();
  }
  return values;
}

async function main() {
  const { values } = parseArgs({
    options: {
      'first-name': { type: 'string' },
      'last-name': { type: 'string' },
      email: { type: 'string' },
      force: { type: 'boolean', default: false },
    },
  });

  console.log('\nCreate the OlivePulse Admin account\n');
  const input = await promptMissing({
    firstName: values['first-name'],
    lastName: values['last-name'],
    email: values.email,
  });

  try {
    const result = await createAdmin({ ...input, force: values.force });
    console.log(`\nAdmin created: ${result.email} (${result.employeeCode})`);
    console.log(`\nOpen this link to choose your password (valid for ${ADMIN_LINK_TTL_HOURS} hours, one use only):\n`);
    console.log(`  ${result.activationUrl}\n`);
    console.log('Make sure the API (npm run dev) and the web app (client: npm run dev) are running first.\n');
  } catch (error) {
    if (error instanceof CreateAdminError) {
      console.error(`\nCould not create the Admin: ${error.message}\n`);
    } else if (error.original?.code === 'ER_NO_SUCH_TABLE') {
      console.error('\nThe database tables are missing. Run "npm run db:migrate" and "npm run db:seed" first.\n');
    } else {
      console.error('\nUnexpected error:', error.message, '\n');
    }
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

if (import.meta.main) {
  await main();
}
