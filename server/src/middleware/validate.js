import { AppError } from '../utils/AppError.js';

/**
 * Validates request parts with zod schemas and stores the cleaned values in req.validated.
 * (Express 5 makes req.query read-only, so parsed values live in req.validated instead.)
 * @param {{ body?: import('zod').ZodType, query?: import('zod').ZodType, params?: import('zod').ZodType }} schemas
 */
export function validate(schemas) {
  return (req, res, next) => {
    const validated = {};
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          const path = issue.path.join('.');
          details.push({ field: part === 'body' ? path : `${part}.${path}`, message: issue.message });
        }
      }
    }

    if (details.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', details));
    }
    req.validated = validated;
    next();
  };
}
