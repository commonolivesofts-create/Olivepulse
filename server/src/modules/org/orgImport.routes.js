import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAnyPermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { IMPORT_TYPES, buildImportTemplate, runImport } from './orgImport.service.js';

const type = z.enum(Object.keys(IMPORT_TYPES), { message: 'Choose what to import.' });

/** One .xlsx or .csv file (at most 5 MB) and three text fields. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 3, parts: 4 },
}).single('file');
function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE')
      return next(new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 5 MB.'));
    if (error)
      return next(new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one file and try again.'));
    if (!req.file) return next(new AppError(400, 'NO_FILE', 'Choose a file to import.'));
    req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    req.body = { ...(req.body ?? {}) };
    next();
  });
}

/** Stage 11D routes: Excel / CSV import of organisation lists and employees (row 23). */
export function createOrgImportRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const canImport = requireAnyPermission('org_masters.manage', 'employees.create');

  router.get('/org-imports/template', canImport, validate({ query: z.object({ type }).strict() }), async (req, res) => {
    const { buffer, name } = await buildImportTemplate(req.auth, v(req).query);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  });
  router.post(
    '/org-imports',
    canImport,
    receiveFile,
    validate({
      body: z
        .object({
          type,
          entityId: z.coerce.number().int().positive({ message: 'Choose the entity.' }),
          mode: z.enum(['PREVIEW', 'IMPORT']),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await runImport(req.auth, v(req).body, req.file, req);
      let message = `${data.valid} of ${data.total} rows are valid.`;
      if (data.imported) message = `${data.total} rows imported.`;
      else if (data.mode === 'IMPORT') message = `Nothing was imported: ${data.errors} row(s) have errors.`;
      sendSuccess(res, { status: data.imported ? 201 : 200, data, message });
    },
  );

  return router;
}
