import { BiometricDeviceEntity, Entity } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { permittedEntities } from '../hrms/hrms.service.js';

/**
 * Shared devices (blueprint table 61a). A device has one owner entity (`biometric_devices.entity_id`, whose
 * timezone reads the device clock) and serves every entity listed in `biometric_device_entities`, the owner
 * included. A device with no link rows (should not happen after the migration) serves its owner only.
 */

/** Ids of the devices that serve an entity. */
export async function deviceIdsForEntity(entityId, transaction) {
  const links = await BiometricDeviceEntity.findAll({ where: { entityId }, attributes: ['deviceId'], transaction });
  return links.map((l) => Number(l.deviceId));
}

/** The entities a device serves (owner first), as Entity rows. */
export async function entitiesForDevice(device, transaction) {
  const links = await BiometricDeviceEntity.findAll({
    where: { deviceId: device.id },
    include: [{ model: Entity, as: 'entity' }],
    transaction,
  });
  const list = links.map((l) => l.entity).filter(Boolean);
  if (!list.some((e) => Number(e.id) === Number(device.entityId))) {
    const owner = device.entity ?? (await Entity.findByPk(device.entityId, { transaction }));
    if (owner) list.push(owner);
  }
  return list.sort((a, b) =>
    Number(a.id) === Number(device.entityId) ? -1 : Number(b.id) === Number(device.entityId) ? 1 : 0,
  );
}

/** Passes when the user may work with at least one entity the device serves (404 otherwise, like entities). */
export async function requireDeviceAccess(auth, device, transaction) {
  const allowed = new Set((await permittedEntities(auth)).map((e) => Number(e.id)));
  const served = await entitiesForDevice(device, transaction);
  if (!served.some((e) => allowed.has(Number(e.id)))) throw new AppError(404, 'NOT_FOUND', 'Device not found.');
  return served;
}
