import { Router } from 'express';
import { z } from 'zod';
import { sequelize, SystemSetting } from '../../database/models/index.js';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { sendSuccess } from '../../utils/response.js';

/**
 * Company colour (2026-12-01): an admin picks one accent colour for the whole app — a ready-made professional preset
 * or a custom colour that stays readable (white text on it, and it on white, at least 4.5:1, WCAG AA). DEFAULT keeps
 * the per-workspace colours of the design. Stored in system_settings (no new table); everyone may read it, also on
 * the sign-in page, because a colour is not a secret.
 */

export const BRAND_SETTING = 'ui.brand_color';
export const BRAND_PRESETS = ['DEFAULT', 'NAVY', 'ROYAL', 'TEAL', 'EMERALD', 'INDIGO', 'PLUM', 'GRAPHITE', 'CRIMSON'];
const DEFAULT = { preset: 'DEFAULT', color: null };

const channel = (hex, i) => {
  const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
/** Contrast of a colour against white (WCAG relative luminance). */
export function contrastWithWhite(hex) {
  const l = 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  return 1.05 / (l + 0.05);
}

export async function getBrand() {
  const row = await SystemSetting.findByPk(BRAND_SETTING);
  return row?.valueJson ?? DEFAULT;
}

const brandSchema = z
  .object({
    preset: z.enum([...BRAND_PRESETS, 'CUSTOM']),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1E3A8A.')
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.preset !== 'CUSTOM') return;
    if (!v.color) {
      ctx.addIssue({ code: 'custom', path: ['color'], message: 'Choose the custom colour.' });
    } else if (contrastWithWhite(v.color) < 4.5) {
      ctx.addIssue({
        code: 'custom',
        path: ['color'],
        message: `This colour is too light: white text on it is ${contrastWithWhite(v.color).toFixed(2)}:1, at least 4.5:1 is needed. Choose a darker shade.`,
      });
    }
  });

/** GET /branding — public (before sign-in). */
export function createBrandingPublicRouter() {
  const router = Router();
  router.get('/branding', async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    sendSuccess(res, { data: await getBrand() });
  });
  return router;
}

/** Admin: read and change the company colour. */
export function createBrandingAdminRouter() {
  const router = Router();
  router.get('/admin/settings/branding', requirePermission('settings.view'), async (req, res) => {
    sendSuccess(res, { data: { ...(await getBrand()), presets: BRAND_PRESETS } });
  });
  router.put(
    '/admin/settings/branding',
    requirePermission('settings.configure'),
    validate({ body: brandSchema }),
    async (req, res) => {
      const body = req.validated.body;
      const value = { preset: body.preset, color: body.preset === 'CUSTOM' ? body.color.toUpperCase() : null };
      const before = await getBrand();
      await sequelize.transaction(async (transaction) => {
        await SystemSetting.upsert(
          { settingKey: BRAND_SETTING, valueJson: value, changedByUserId: req.auth.user.id },
          { transaction },
        );
        await recordAudit(
          {
            ...auditContext(req),
            action: 'SETTING_CHANGED',
            resourceType: 'setting',
            resourceId: BRAND_SETTING,
            oldValue: before,
            newValue: value,
          },
          transaction,
        );
      });
      sendSuccess(res, { data: { ...value, presets: BRAND_PRESETS }, message: 'Company colour saved.' });
    },
  );
  return router;
}
