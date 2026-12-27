import { sql } from 'drizzle-orm';
import type { RequestHandler } from 'express';
import type { AppDatabase } from '../db/database.js';

export function healthHandler(db: AppDatabase): RequestHandler {
  return (_req, res) => {
    try {
      db.get(sql`select 1`);
      res.json({ status: 'ok' });
    } catch (error) {
      // pino-http logs this error together with the request.
      res.err = error instanceof Error ? error : new Error(String(error));
      res.status(503).json({ status: 'error' });
    }
  };
}
