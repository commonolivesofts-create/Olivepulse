import { NotificationOutbox } from '../database/models/index.js';

/**
 * Records that something happened that may need notifications (transactional outbox, risk R-10).
 * Call it with the transaction of the change itself: the event is saved only if the change is saved,
 * and the worker sends the notifications afterwards — even if the API stops right after the change.
 * The event key is unique, so the same event is never queued twice.
 *
 * @param {{ eventType: string, aggregateType: string, aggregateId: number|string, eventKey: string, payload: object }} event
 * @param {import('sequelize').Transaction} transaction
 */
export function enqueueEvent({ eventType, aggregateType, aggregateId, eventKey, payload }, transaction) {
  return NotificationOutbox.create(
    { eventType, aggregateType, aggregateId, eventKey, eventPayloadJson: payload },
    { transaction },
  );
}
