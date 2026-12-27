import express from 'express';
import type { Logger } from 'pino';
import type { AppDatabase } from './db/database.js';
import { currentEmployeeHandler, registerHandler } from './employees/employees.js';
import { errorHandler, notFoundHandler } from './errors.js';
import { healthHandler } from './health/health.js';
import { requestLogger } from './logger.js';
import {
  changeMovementHandler,
  deleteMovementHandler,
  listMovementsHandler,
  recordMovementHandler,
} from './movements/movements.js';
import {
  addProductHandler,
  changeProductHandler,
  deleteProductHandler,
  getProductHandler,
  listProductsHandler,
} from './products/products.js';
import { requireSession, signInHandler, signOutHandler } from './sessions/sessions.js';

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

  // Public routes. They parse their own bodies, because the guard below comes before parsing.
  app.get('/health', healthHandler(db));
  app.post('/employees', express.json(), registerHandler(db));
  app.post('/sessions', express.json(), signInHandler(db, { secureCookies }));

  // Everything mounted below this line requires a session, including unknown routes.
  app.use(requireSession(db));
  app.use(express.json());

  app.get('/employees/me', currentEmployeeHandler);
  app.delete('/sessions/current', signOutHandler(db, { secureCookies }));

  app.post('/products', addProductHandler(db));
  app.get('/products', listProductsHandler(db));
  app.get('/products/:id', getProductHandler(db));
  app.patch('/products/:id', changeProductHandler(db));
  app.delete('/products/:id', deleteProductHandler(db));

  app.post('/products/:id/movements', recordMovementHandler(db));
  app.get('/products/:id/movements', listMovementsHandler(db));
  app.patch('/movements/:id', changeMovementHandler(db));
  app.delete('/movements/:id', deleteMovementHandler(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
