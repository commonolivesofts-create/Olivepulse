import { AppError } from '../utils/AppError.js';

/** Turns any unmatched route into a 404 in the standard error format. */
export function notFound(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}
