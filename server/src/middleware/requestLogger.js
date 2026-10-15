import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import { logger } from '../utils/logger.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Gives every request an id (req.id), returns it in the X-Request-Id header,
 * and writes one structured log line per request.
 */
export const requestLogger = pinoHttp({
  logger,
  genReqId(req, res) {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', id);
    return id;
  },
  // Keep request logs short: no headers, bodies or cookies.
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
  // Unexpected errors are logged in full once by errorHandler, so the request line stays short.
  customErrorObject: (req, res, error, { req: reqLog, res: resLog, responseTime }) => ({
    req: reqLog,
    res: resLog,
    responseTime,
  }),
  customErrorMessage: (req, res) => `request failed with status ${res.statusCode}`,
  customLogLevel(req, res, error) {
    if (error || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
});
