import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/response.js';

/**
 * Central error handler. Known errors keep their status and message;
 * everything else becomes a generic 500 so internal details (SQL, stack traces) never leak.
 */
// Express recognises error handlers by their four arguments, so `next` must stay.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // Expected errors are already visible in the request log line (status code); no stack trace needed.
  if (err instanceof AppError) {
    return sendError(res, { status: err.statusCode, code: err.code, message: err.message, details: err.details });
  }

  // Two requests raced to use the same unique value (e.g. the same email); the database stopped the second one.
  if (err.name === 'SequelizeUniqueConstraintError') {
    return sendError(res, {
      status: 409,
      code: 'CONFLICT',
      message: 'This value is already in use. Please refresh and try again.',
    });
  }

  // Malformed JSON body sent by the client.
  if (err.type === 'entity.parse.failed') {
    return sendError(res, { status: 400, code: 'INVALID_JSON', message: 'Request body is not valid JSON' });
  }

  // Body larger than the configured limit.
  if (err.type === 'entity.too.large') {
    return sendError(res, { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' });
  }

  req.log.error({ err }, 'Unhandled error');
  return sendError(res, { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' });
}
