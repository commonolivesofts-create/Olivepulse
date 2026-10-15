import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { requestLogger } from './middleware/requestLogger.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createSystemRouter } from './modules/system/system.routes.js';

/**
 * Builds the Express app without starting it, so tests can use it directly.
 * @param {{ clientOrigin: string, checkDatabase: () => Promise<{ latencyMs: number }> }} options
 */
export function createApp({ clientOrigin, checkDatabase }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.use(createSystemRouter({ checkDatabase }));
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
