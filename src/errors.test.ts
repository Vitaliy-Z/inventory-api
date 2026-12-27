import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { errorHandler } from './errors.js';

function buildApp() {
  const db = openDatabase(':memory:');
  migrate(db, { migrationsFolder: './drizzle' });
  return createApp({ db, logger: pino({ level: 'silent' }) });
}

test('an unknown route responds 404 in the shared error format to a signed-in employee', async () => {
  const app = buildApp();
  const ada = { email: 'ada@example.com', password: 'correct horse', name: 'Ada Lovelace' };
  await request(app).post('/employees').send(ada);
  const signedIn = await request(app).post('/sessions').send(ada);

  const response = await request(app)
    .get('/missing')
    .set('Cookie', signedIn.get('Set-Cookie') ?? []);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
});

test('malformed JSON responds 400 in the shared error format', async () => {
  const response = await request(buildApp())
    .post('/employees')
    .set('Content-Type', 'application/json')
    .send('{"broken":');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'BAD_REQUEST', message: 'Malformed JSON in request body' },
  });
});

test('an unexpected error responds 500 without leaking its message', async () => {
  // Mount the handler on a route that always fails, so the test does not depend on a real one.
  const app = express();
  app.get('/boom', () => {
    throw new Error('secret detail');
  });
  app.use(errorHandler);

  const response = await request(app).get('/boom');

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
  });
});
