import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { errorHandler } from './errors.js';

function buildApp() {
  return createApp({ db: openDatabase(':memory:'), logger: pino({ level: 'silent' }) });
}

test('an unknown route responds 404 in the shared error format', async () => {
  const response = await request(buildApp()).get('/missing');

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
});

test('malformed JSON responds 400 in the shared error format', async () => {
  const response = await request(buildApp())
    .post('/health')
    .set('Content-Type', 'application/json')
    .send('{"broken":');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'BAD_REQUEST', message: 'Malformed JSON in request body' },
  });
});

test('an unexpected error responds 500 without leaking its message', async () => {
  // The skeleton has no route that can fail unexpectedly, so mount the handler on one that does.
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
