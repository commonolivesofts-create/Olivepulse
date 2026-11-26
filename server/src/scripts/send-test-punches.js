/**
 * Sends test scans to the collector API, as a collector would (until the real collector of Stage 9D runs).
 * For trying the intake by hand on your own computer; it sends nothing anywhere else.
 *
 *   npm run collector:send -- --key opc_… --device OES-GATE --user 101 --time "2026-11-26 09:05:00"
 *   npm run collector:send -- --key opc_… --device OES-GATE --user 101 --time "2026-11-26 09:05:00" --time "2026-11-26 17:40:00"
 *
 * Options: --url (default http://localhost:4000), --key, --device, --user, --time (one or more, device clock time).
 *
 * Heartbeat instead of scans (Stage 9C), as the collector sends every minute:
 *   npm run collector:send -- --key opc_… --heartbeat --device OES-GATE            (device reachable)
 *   npm run collector:send -- --key opc_… --heartbeat --device OES-GATE --down     (device not reachable)
 * Each scan gets its own observation key, so sending the same command twice sends two different observations;
 * add --same to reuse fixed keys and see "ALREADY_STORED".
 */
import { randomUUID } from 'node:crypto';

function parse(argv) {
  const options = { times: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i];
    const value = argv[i + 1];
    if (name === '--same') options.same = true;
    else if (name === '--heartbeat') options.heartbeat = true;
    else if (name === '--down') options.down = true;
    else if (name === '--time') {
      options.times.push(value);
      i += 1;
    } else if (name.startsWith('--')) {
      options[name.slice(2)] = value;
      i += 1;
    }
  }
  return options;
}

const options = parse(process.argv.slice(2));
const url = options.url ?? 'http://localhost:4000';

if (options.heartbeat) {
  const response = await fetch(`${url}/api/v1/collector/v1/heartbeat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${options.key}` },
    body: JSON.stringify({
      version: 'test-tool',
      uptimeSeconds: 60,
      queue: { pending: 0, failed: 0 },
      devices: options.device
        ? [
            {
              deviceCode: options.device,
              connected: !options.down,
              ...(options.down ? { error: 'Test: not reachable' } : {}),
            },
          ]
        : [],
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`Refused (${response.status}): ${body?.error?.message ?? 'no answer'}`);
    process.exit(1);
  }
  console.log(`Heartbeat accepted. Devices: ${body.data.devices.map((d) => d.deviceCode).join(', ') || 'none'}.`);
  for (const r of body.data.recoveryRequests)
    console.log(`Queued re-read #${r.id}: ${r.deviceCode} ${r.fromAt} → ${r.toAt}`);
  process.exit(0);
}
if (!options.key || !options.device || !options.user || options.times.length === 0) {
  console.error('Usage: npm run collector:send -- --key opc_… --device CODE --user 101 --time "YYYY-MM-DD HH:MM:SS"');
  process.exit(1);
}

const records = options.times.map((time, i) => ({
  observationKey: options.same
    ? `test-${options.device}-${options.user}-${time.replace(/\D/g, '')}`
    : `test-${randomUUID()}`,
  deviceCode: options.device,
  deviceUserId: String(options.user),
  deviceTime: time,
  punchCode: String(i % 2),
}));

const response = await fetch(`${url}/api/v1/collector/v1/punches`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${options.key}` },
  body: JSON.stringify({ batchKey: `test-${randomUUID()}`, records }),
});
const body = await response.json().catch(() => null);
if (!response.ok) {
  console.error(`Refused (${response.status}): ${body?.error?.message ?? 'no answer'}`);
  process.exit(1);
}
for (const r of body.data.results) {
  const time = records.find((x) => x.observationKey === r.observationKey)?.deviceTime;
  console.log(`${time}  ${r.status}${r.result ? ` (${r.result})` : ''}${r.reason ? ` — ${r.reason}` : ''}`);
}
