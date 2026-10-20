/**
 * Server monitor (Stage 5E): checks the API, the website, the worker, email, disk space, the HTTPS certificate
 * and the nightly backup, and emails the Admins when something is wrong. On the server it runs every 5 minutes
 * from olivepulse-monitor.timer; you can also run it by hand inside server/:
 *   npm run monitor                                  check now and print the results
 *   npm run monitor -- --backups /opt/olivepulse/backups   also check the backups in that folder
 *   npm run monitor -- --test-email                  also send a test alert to every active Admin
 * What was already reported is kept in a state file: $STATE_DIRECTORY/state.json under systemd, otherwise
 * server/.monitor/state.json (git-ignored), or --state <file>.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { sequelize } from '../database/models/index.js';
import { decideAlerts, emailAdmins, runChecks } from '../services/monitor.service.js';

const { values } = parseArgs({
  options: {
    backups: { type: 'string' },
    state: { type: 'string' },
    'test-email': { type: 'boolean', default: false },
  },
});
const stateFile =
  values.state ??
  (process.env.STATE_DIRECTORY
    ? path.join(process.env.STATE_DIRECTORY, 'state.json')
    : fileURLToPath(new URL('../../.monitor/state.json', import.meta.url)));

async function readState() {
  try {
    return JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {
    return {}; // first run, or an unreadable file: start again
  }
}

async function saveState(state) {
  await mkdir(path.dirname(stateFile), { recursive: true });
  await writeFile(`${stateFile}.tmp`, JSON.stringify(state, null, 2));
  await rename(`${stateFile}.tmp`, stateFile);
}

async function main() {
  const now = new Date();
  const results = await runChecks({ backupDir: values.backups, now });
  for (const r of results) console.log(`${r.ok ? 'OK     ' : 'PROBLEM'} ${r.label}: ${r.message}`);

  const previous = await readState();
  const decision = decideAlerts(previous, results, now);
  if (values['test-email']) {
    const sent = await emailAdmins({
      problems: [{ label: 'Test', message: 'this is a test alert from the server monitor — nothing is wrong' }],
      recovered: [],
    });
    console.log(`test alert emailed to ${sent} Admin(s)`);
  }
  if (decision.send) {
    try {
      const sent = await emailAdmins(decision);
      console.log(`${decision.problems.length > 0 ? 'alert' : '"working again"'} emailed to ${sent} Admin(s)`);
    } catch (err) {
      // Not sent (database or email down): forget that it was reported, so the next run tries again.
      console.error(`ALERT NOT SENT: ${err.code ?? err.message}`);
      for (const r of decision.problems) decision.state[r.key].alertedAt = previous[r.key]?.alertedAt ?? null;
      process.exitCode = 1;
    }
  }
  await saveState(decision.state);
}

try {
  await main();
} catch (err) {
  console.error('Monitor failed:', err.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
