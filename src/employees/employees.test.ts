import { Writable } from 'node:stream';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../app.js';
import { openDatabase } from '../db/database.js';
import { createLogger } from '../logger.js';

const ada = { email: 'ada@example.com', password: 'correct horse', name: 'Ada Lovelace' };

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

test('registering responds 201 with the employee and does not sign them in', async () => {
  const { app } = buildApp();

  const response = await request(app)
    .post('/employees')
    .send({ ...ada, email: '  Ada@Example.COM ', name: '  Ada Lovelace ' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    email: 'ada@example.com',
    name: 'Ada Lovelace',
  });
  expect(response.headers).not.toHaveProperty('set-cookie');
});

test('an email that is already registered responds 409 in any letter case', async () => {
  const { app } = buildApp();
  await request(app).post('/employees').send(ada);

  const response = await request(app)
    .post('/employees')
    .send({ ...ada, email: 'ADA@example.com' });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: 'CONFLICT', message: 'email is already registered' },
  });
});

test('of two simultaneous registrations with one email only one succeeds', async () => {
  const { app } = buildApp();

  const responses = await Promise.all([
    request(app).post('/employees').send(ada),
    request(app).post('/employees').send(ada),
  ]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
});

test.each([
  ['a missing email', { email: undefined }, 'email'],
  ['an email that is not a string', { email: 42 }, 'email'],
  ['an email without a domain', { email: 'ada@' }, 'email'],
  ['an email with a space inside', { email: 'ada l@example.com' }, 'email'],
  ['an email over 254 characters', { email: `${'a'.repeat(243)}@example.com` }, 'email'],
  ['a missing password', { password: undefined }, 'password'],
  ['a password that is not a string', { password: 12345678 }, 'password'],
  ['a password of 7 characters', { password: 'secret7' }, 'password'],
  ['a password of 7 emoji', { password: '🔑'.repeat(7) }, 'password'],
  ['a password of 129 characters', { password: 'x'.repeat(129) }, 'password'],
  ['a missing name', { name: undefined }, 'name'],
  ['a blank name', { name: '   ' }, 'name'],
  ['a name of 101 characters', { name: 'n'.repeat(101) }, 'name'],
])('%s responds 400 naming the field', async (_case, change, field) => {
  const { app } = buildApp();
  const body = { ...ada, ...change };

  const response = await request(app).post('/employees').send(body);

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
  expect(response.body.error.message).toMatch(new RegExp(`^${field} `));
  if (body.password !== undefined) {
    expect(response.text).not.toContain(String(body.password));
  }
});

test('a request without a JSON body responds 400', async () => {
  const { app } = buildApp();

  const response = await request(app).post('/employees');

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
});

test.each([
  ['8 characters', { password: 'x'.repeat(8) }],
  ['128 characters', { password: 'x'.repeat(128) }],
  ['128 emoji', { password: '🔑'.repeat(128) }],
  ['spaces at both ends and Unicode', { password: '  пароль ' }],
  ['only spaces', { password: ' '.repeat(8) }],
])('a password of %s is accepted', async (_case, change) => {
  const { app } = buildApp();

  const response = await request(app)
    .post('/employees')
    .send({ ...ada, ...change });

  expect(response.status).toBe(201);
});

test('a name of 100 characters is accepted', async () => {
  const { app } = buildApp();

  const response = await request(app)
    .post('/employees')
    .send({ ...ada, name: 'n'.repeat(100) });

  expect(response.status).toBe(201);
});

test('the database holds a salted scrypt hash instead of the password', async () => {
  const { app, db } = buildApp();
  await request(app).post('/employees').send(ada);
  await request(app)
    .post('/employees')
    .send({ ...ada, email: 'grace@example.com' });

  const rows = db.all<{ password_hash: string }>(sql`select * from employees`);

  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toContain(ada.password);
  // Algorithm, cost parameters (N, r, p), salt and key.
  expect(rows[0]!.password_hash).toMatch(/^scrypt\$32768\$8\$3\$[\w-]{22}\$[\w-]{43}$/);
  expect(rows[0]!.password_hash).not.toBe(rows[1]!.password_hash);
});

test('neither the password nor its hash reaches the logs, even when the database fails', async () => {
  const { app, db, lines } = buildApp();
  await request(app).post('/employees').send(ada);
  await request(app).post('/employees').send(ada);
  await request(app)
    .post('/employees')
    .send({ ...ada, name: '' });
  db.run(
    sql`create trigger fail before insert on employees begin select raise(abort, 'disk trouble'); end`,
  );
  const failed = await request(app).post('/employees').send(ada);

  expect(failed.status).toBe(500);
  expect(lines).toHaveLength(4);
  expect(lines[3]).toContain('disk trouble');
  expect(lines.join('')).not.toContain(ada.password);
  expect(lines.join('')).not.toContain('scrypt$');
});

test.each([
  ['a trailing comma', '{"password":"SECRETPASS1",}'],
  ['an unquoted password', '{"password":SECRETPASS1}'],
])('malformed JSON with %s keeps the password out of the logs', async (_case, body) => {
  const { app, lines } = buildApp();

  const response = await request(app)
    .post('/employees')
    .set('Content-Type', 'application/json')
    .send(body);

  expect(response.status).toBe(400);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain('Malformed JSON in request body');
  // The parser quotes only the start of an unquoted value.
  expect(lines[0]).not.toContain('SECRET');
});
