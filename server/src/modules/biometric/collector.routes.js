import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { intake, requireCollector } from './biometricIntake.service.js';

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

  return router;
}
