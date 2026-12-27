import express from 'express';
import type { Logger } from 'pino';
import type { AppDatabase } from './db/database.js';
import { registerHandler } from './employees/employees.js';
import { errorHandler, notFoundHandler } from './errors.js';
import { healthHandler } from './health/health.js';
import { requestLogger } from './logger.js';

export interface AppDependencies {
  db: AppDatabase;
  logger: Logger;
}

export function createApp({ db, logger }: AppDependencies) {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestLogger(logger));
  app.use(express.json());

  app.get('/health', healthHandler(db));
  app.post('/employees', registerHandler(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
