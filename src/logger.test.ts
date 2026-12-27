import { Writable } from 'node:stream';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { createLogger } from './logger.js';

function buildApp() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(String(chunk));
      callback();
    },
  });
  const db = openDatabase(':memory:');
  migrate(db, { migrationsFolder: './drizzle' });
  const app = createApp({ db, logger: createLogger({ level: 'info', destination }) });
  return { app, db, lines };
}

test('requests are logged with method, path, status and duration', async () => {
  const { app, lines } = buildApp();

  await request(app).get('/missing');

  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0]!)).toMatchObject({
    req: { method: 'GET', url: '/missing' },
    res: { statusCode: 401 },
    responseTime: expect.any(Number),
  });
});

test('credentials are redacted from request logs', async () => {
  const { app, lines } = buildApp();

  await request(app)
    .get('/missing')
    .set('Authorization', 'Bearer secret-token')
    .set('Cookie', 'session=secret-session');

  expect(lines).toHaveLength(1);
  expect(lines[0]).not.toContain('secret-token');
  expect(lines[0]).not.toContain('secret-session');
});

test('successful health checks are not logged, failed ones are', async () => {
  const { app, db, lines } = buildApp();

  await request(app).get('/health');
  expect(lines).toHaveLength(0);

  db.$client.close();
  await request(app).get('/health');
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0]!)).toMatchObject({
    level: 50,
    err: { message: 'The database connection is not open' },
  });
});
