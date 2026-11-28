/**
 * Copies employee device-ID mappings from one biometric device to another (e.g. when an entity's people punch on a
 * shared device), then reprocesses the stored UNMAPPED punches of the target device.
 *
 *   node --env-file=.env src/scripts/copy-biometric-mappings.js --db olivepulse_prod_copy --from OSPL-DEVICE --to ESSL001
 *   node --env-file=.env src/scripts/copy-biometric-mappings.js --db olivepulse_prod_copy --from OSPL-DEVICE --to ESSL001 --apply
 *
 * Without --apply nothing is written (audit only). --db must equal DB_NAME, so it never runs on the wrong database.
 * Same rules as the mapping screen: on the target device a user ID means one person at a time, a person has one ID at
 * a time, and the person must be assigned to an entity the device serves. A mapping that already exists (same person,
 * ID and dates) is skipped, so a rerun adds nothing. Conflicts are reported and never changed. The source mappings,
 * devices, raw punches and attendance are not deleted; reprocessing only matches stored UNMAPPED punches again.
 */
import { Op } from 'sequelize';
import {
  sequelize,
  BiometricDevice,
  Employee,
  EmployeeBiometricId,
  EmployeeEntityAssignment,
} from '../database/models/index.js';
import { recordAudit } from '../services/audit.service.js';
import { reprocess } from '../modules/biometric/biometricIntake.service.js';
import { entitiesForDevice } from '../modules/biometric/deviceEntities.js';

const END = '9999-12-31';
const args = Object.fromEntries(
  process.argv.slice(2).reduce((list, a, i, all) => {
    if (a === '--apply') list.push(['apply', true]);
    else if (a.startsWith('--')) list.push([a.slice(2), all[i + 1]]);
    return list;
  }, []),
);

const overlaps = (a, from, to) => a.effectiveFrom <= (to ?? END) && from <= (a.effectiveTo ?? END);

async function main() {
  if (!args.db || args.db !== process.env.DB_NAME) {
    throw new Error(`Refusing: pass --db ${process.env.DB_NAME ?? '<name>'} to confirm the database.`);
  }
  const source = await BiometricDevice.findOne({ where: { code: args.from } });
  const target = await BiometricDevice.findOne({ where: { code: args.to } });
  if (!source || !target) throw new Error('Unknown --from or --to device code.');
  if (target.status !== 'ACTIVE') throw new Error(`${target.code} is not ACTIVE.`);
  const served = (await entitiesForDevice(target)).map((e) => Number(e.id));

  const wanted = await EmployeeBiometricId.findAll({
    where: { deviceId: source.id },
    include: [{ model: Employee, as: 'employee', attributes: ['employeeCode', 'displayName'] }],
    order: [['id', 'ASC']],
  });
  const existing = await EmployeeBiometricId.findAll({ where: { deviceId: target.id } });
  const plan = { create: [], present: [], conflict: [] };
  for (const m of wanted) {
    const row = {
      employeeId: Number(m.employeeId),
      who: `${m.employee.employeeCode} ${m.employee.displayName}`,
      deviceUserId: m.deviceUserId,
      effectiveFrom: m.effectiveFrom,
      effectiveTo: m.effectiveTo,
    };
    const same = existing.find(
      (e) =>
        Number(e.employeeId) === row.employeeId &&
        e.deviceUserId === row.deviceUserId &&
        e.effectiveFrom === row.effectiveFrom &&
        e.effectiveTo === row.effectiveTo,
    );
    if (same) {
      plan.present.push(row);
      continue;
    }
    const idClash = existing.find(
      (e) => e.deviceUserId === row.deviceUserId && overlaps(e, row.effectiveFrom, row.effectiveTo),
    );
    const personClash = existing.find(
      (e) => Number(e.employeeId) === row.employeeId && overlaps(e, row.effectiveFrom, row.effectiveTo),
    );
    const member = await EmployeeEntityAssignment.findOne({
      where: {
        employeeId: row.employeeId,
        entityId: served,
        effectiveFrom: { [Op.lte]: row.effectiveTo ?? row.effectiveFrom },
        [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: row.effectiveFrom } }],
      },
    });
    const reason = idClash
      ? `user ID ${row.deviceUserId} already mapped to employee ${idClash.employeeId} on ${target.code}`
      : personClash
        ? `already has user ID ${personClash.deviceUserId} on ${target.code}`
        : !member
          ? `not assigned to an entity ${target.code} serves`
          : null;
    if (reason) plan.conflict.push({ ...row, reason });
    else plan.create.push(row);
  }

  console.log(`Database ${process.env.DB_NAME}: ${wanted.length} mapping(s) on ${source.code} → ${target.code}`);
  console.table(
    plan.create.map(({ who, deviceUserId, effectiveFrom, effectiveTo }) => ({
      who,
      deviceUserId,
      effectiveFrom,
      effectiveTo,
    })),
  );
  console.log(
    `to add ${plan.create.length}, already present ${plan.present.length}, conflicts ${plan.conflict.length}`,
  );
  for (const c of plan.conflict) console.log(`  CONFLICT ${c.who} (ID ${c.deviceUserId}): ${c.reason}`);
  if (!args.apply) {
    console.log('Audit only. Add --apply to write.');
    return;
  }

  await sequelize.transaction(async (transaction) => {
    for (const row of plan.create) {
      await EmployeeBiometricId.create(
        {
          deviceId: target.id,
          employeeId: row.employeeId,
          deviceUserId: row.deviceUserId,
          effectiveFrom: row.effectiveFrom,
          effectiveTo: row.effectiveTo,
          createdByUserId: null,
        },
        { transaction },
      );
      await recordAudit(
        {
          actorUserId: null,
          action: 'BIOMETRIC_ID_MAPPED',
          resourceType: 'employee',
          resourceId: row.employeeId,
          newValue: {
            device: target.code,
            deviceUserId: row.deviceUserId,
            effectiveFrom: row.effectiveFrom,
            effectiveTo: row.effectiveTo,
            copiedFrom: source.code,
          },
        },
        transaction,
      );
    }
  });
  console.log(`Added ${plan.create.length} mapping(s). Reprocessing stored punches of ${target.code}…`);
  const log = { error: (obj, msg) => console.error(msg, obj?.err?.message ?? '') };
  const totals = await reprocess({ deviceId: target.id }, { log });
  console.log('Reprocess:', totals);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
