import express from 'express';
import type { Logger } from 'pino';
import type { AppDatabase } from './db/database.js';
import { registerHandler } from './employees/employees.js';
import { errorHandler, notFoundHandler } from './errors.js';
import { healthHandler } from './health/health.js';
import { requestLogger } from './logger.js';
import { signInHandler } from './sessions/sessions.js';

export interface AppDependencies {
  db: AppDatabase;
  logger: Logger;
  /** Whether browsers may send the session cookie over HTTPS only. Defaults to true. */
  secureCookies?: boolean;
}

export function createApp({ db, logger, secureCookies = true }: AppDependencies) {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestLogger(logger));
  app.use(express.json());

  app.get('/health', healthHandler(db));
  app.post('/employees', registerHandler(db));
  app.post('/sessions', signInHandler(db, { secureCookies }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
