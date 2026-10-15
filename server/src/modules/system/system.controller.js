import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';

/**
 * Builds the health/readiness handlers.
 * The database check is passed in so tests can replace it.
 * @param {{ checkDatabase: () => Promise<{ latencyMs: number }> }} deps
 */
export function createSystemController({ checkDatabase }) {
  return {
    /** Liveness: the API process is running. Does not touch the database. */
    health(req, res) {
      return sendSuccess(res, {
        data: {
          status: 'ok',
          uptimeSeconds: Math.round(process.uptime()),
          timestamp: new Date().toISOString(),
        },
      });
    },

    /** Readiness: the API can serve real requests, including the database. */
    async ready(req, res) {
      try {
        const { latencyMs } = await checkDatabase();
        return sendSuccess(res, {
          data: {
            status: 'ready',
            database: { status: 'up', latencyMs },
            timestamp: new Date().toISOString(),
          },
        });
      } catch (err) {
        req.log.warn({ dbError: err.original?.code ?? err.name, detail: err.message }, 'Database unreachable');
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'The database is not reachable');
      }
    },
  };
}
