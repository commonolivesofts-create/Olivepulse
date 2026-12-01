import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { sequelize, checkDatabaseConnection } from './database/index.js';
import { createApp } from './app.js';

const app = createApp({
  clientOrigin: env.clientOrigin,
  allowedOrigins: [...new Set([env.clientOrigin, env.appUrl, ...env.extraOrigins])],
  trustProxy: env.trustProxy,
  checkDatabase: checkDatabaseConnection,
});

const server = app.listen(env.port, env.host, async () => {
  logger.info(`OlivePulse API listening on http://${env.host ?? 'localhost'}:${env.port}/api/v1 (${env.nodeEnv})`);

  // Report the database state at startup, but keep running if it is down:
  // /api/v1/ready will show the problem until the database is back.
  try {
    const { latencyMs } = await checkDatabaseConnection();
    logger.info(`Database "${env.db.name}" connected on ${env.db.host}:${env.db.port} (${latencyMs} ms)`);
  } catch (err) {
    logger.error(
      { dbError: err.original?.code ?? err.name, detail: err.message },
      'Database connection failed. Is MySQL running (XAMPP) and is server/.env correct?',
    );
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    logger.fatal(`Port ${env.port} is already in use. Stop the other program or change PORT in server/.env.`);
  } else {
    logger.fatal({ err }, 'Server failed to start');
  }
  process.exit(1);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received, shutting down`);
  server.close(async () => {
    await sequelize.close();
    process.exit(0);
  });
  // Force exit if open connections keep the server alive.
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
