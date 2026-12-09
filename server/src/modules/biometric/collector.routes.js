import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { intake, requireCollector } from './biometricIntake.service.js';
import { finishRecovery, heartbeat, startRecovery } from './biometricMonitor.service.js';
import { employeeSyncSignal, listEmployeesForCollector, MAX_LIMIT } from './employeeSync.service.js';

export const MAX_RECORDS = 500;
const key = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_.:-]+$/, 'Use letters, digits, dot, colon, dash or underscore only.');
const intakeSchema = {
  body: z
    .object({
      batchKey: key(64),
      records: z
        .array(
          z
            .object({
              observationKey: key(64),
              deviceCode: key(30),
              deviceEventKey: key(64).optional(),
              deviceUserId: z.string().trim().min(1).max(32),
              deviceTime: z.string().length(19, 'Use YYYY-MM-DD HH:MM:SS.'),
              punchCode: z.string().max(10).optional(),
              verifyMode: z.string().max(10).optional(),
            })
            .strict(),
        )
        .min(1, 'Send at least one record; do not send empty batches.')
        .max(MAX_RECORDS, `At most ${MAX_RECORDS} records per batch.`),
    })
    .strict(),
};

/**
 * The collector API (rows 71, 77, 187): machine-authenticated with the collector key (no cookies, so no CSRF),
 * outbound from the collector only, and rate-limited per collector.
 */
export function createCollectorRouter({ limit = 120 } = {}) {
  const router = Router();
  const perCollector = rateLimit({
    windowMs: 60 * 1000,
    limit,
    keyGenerator: (req) => `collector:${req.collector.id}`,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many uploads from this collector; slow down and retry.')),
  });

  router.post('/collector/v1/punches', requireCollector, perCollector, validate(intakeSchema), async (req, res) => {
    const data = await intake(req.collector, req.validated.body, req);
    sendSuccess(res, { data });
  });

  // Heartbeat (row 69): the collector's state and its devices; answers with queued recovery reads and settings.
  router.post(
    '/collector/v1/heartbeat',
    requireCollector,
    perCollector,
    validate({
      body: z
        .object({
          version: z.string().max(30),
          uptimeSeconds: z.number().int().min(0),
          queue: z.object({ pending: z.number().int().min(0), failed: z.number().int().min(0) }).strict(),
          lastUploadAt: z.iso.datetime({ offset: true }).nullable().optional(),
          recovering: z.boolean().optional(),
          errorCount: z.number().int().min(0).optional(),
          devices: z
            .array(
              z
                .object({
                  deviceCode: key(30),
                  connected: z.boolean(),
                  error: z.string().max(500).optional(),
                  retainedCount: z.number().int().min(0).optional(),
                  clockOffsetSeconds: z.number().int().optional(),
                })
                .strict(),
            )
            .max(100)
            .default([]),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await heartbeat(req.collector, req.validated.body);
      // Added field only: tells the collector when employee data in its scope last changed (pull trigger).
      data.employeeSync = await employeeSyncSignal(req.collector);
      sendSuccess(res, { data });
    },
  );
  // Employee sync: full snapshot without a cursor, then only changes after the cursor it was given.
  router.get(
    '/collector/v1/employees',
    requireCollector,
    perCollector,
    validate({
      query: z
        .object({
          cursor: z
            .string()
            .max(200)
            .regex(/^[A-Za-z0-9_-]+$/, 'The cursor must be the value from meta.nextCursor.')
            .optional(),
          limit: z.coerce.number().int().min(1).max(MAX_LIMIT).optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const { data, meta } = await listEmployeesForCollector(req.collector, req.validated.query);
      sendSuccess(res, { data, meta });
    },
  );
  const recoveryId = { params: z.object({ id: z.coerce.number().int().positive() }) };
  router.post(
    '/collector/v1/recovery/:id/start',
    requireCollector,
    perCollector,
    validate(recoveryId),
    async (req, res) => {
      sendSuccess(res, { data: await startRecovery(req.collector, req.validated.params.id) });
    },
  );
  router.post(
    '/collector/v1/recovery/:id/finish',
    requireCollector,
    perCollector,
    validate({
      ...recoveryId,
      body: z
        .object({
          status: z.enum(['DONE', 'FAILED']),
          result: z
            .object({
              scanned: z.number().int().min(0).optional(),
              sent: z.number().int().min(0).optional(),
              skipped: z.number().int().min(0).optional(),
              error: z.string().max(500).optional(),
              mode: z.string().max(30).optional(),
            })
            .strict()
            .optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await finishRecovery(req.collector, req.validated.params.id, req.validated.body) });
    },
  );

  return router;
}
