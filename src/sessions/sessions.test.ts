import { createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import request from 'supertest';
import { expect, onTestFinished, test, vi } from 'vitest';
import { createApp, type AppDependencies } from '../app.js';
import { openDatabase } from '../db/database.js';
import { createLogger } from '../logger.js';

const ada = { email: 'ada@example.com', password: 'correct horse', name: 'Ada Lovelace' };
const credentials = { email: ada.email, password: ada.password };

/** Builds the app with Ada already registered. */
async function buildApp(options: Pick<AppDependencies, 'secureCookies'> = {}) {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(String(chunk));
      callback();
    },
  });
  const db = openDatabase(':memory:');
  migrate(db, { migrationsFolder: './drizzle' });
  const app = createApp({ db, logger: createLogger({ level: 'info', destination }), ...options });
  await request(app).post('/employees').send(ada);
  return { app, db, lines };
}

/** Splits the only `Set-Cookie` header into the token and the attributes. */
function readCookie(response: request.Response) {
  const cookies = response.get('Set-Cookie') ?? [];
  expect(cookies).toHaveLength(1);
  const [pair, ...attributes] = cookies[0]!.split('; ');
  expect(pair).toMatch(/^session=/);
  return { token: pair!.slice('session='.length), attributes };
}

test('signing in responds 201 with the employee and sets a secure seven-day cookie', async () => {
  const { app } = await buildApp();

  const response = await request(app)
    .post('/sessions')
    .send({ ...credentials, email: ' ADA@Example.com ' });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    email: 'ada@example.com',
    name: 'Ada Lovelace',
  });
  const { token, attributes } = readCookie(response);
  // 32 bytes in base64url.
  expect(token).toMatch(/^[\w-]{43}$/);
  expect(attributes.filter((attribute) => !attribute.startsWith('Expires=')).sort()).toEqual([
    'HttpOnly',
    'Max-Age=604800',
    'Path=/',
    'SameSite=Lax',
    'Secure',
  ]);
});

test('the cookie lacks Secure when the app is told so', async () => {
  const { app } = await buildApp({ secureCookies: false });

  const response = await request(app).post('/sessions').send(credentials);

  const { attributes } = readCookie(response);
  expect(attributes).toContain('HttpOnly');
  expect(attributes).not.toContain('Secure');
});

test('an unknown email and a wrong password give identical 401 responses', async () => {
  const { app } = await buildApp();

  const wrongPassword = await request(app)
    .post('/sessions')
    .send({ ...credentials, password: 'wrong horse' });
  const unknownEmail = await request(app)
    .post('/sessions')
    .send({ ...credentials, email: 'grace@example.com' });

  expect(wrongPassword.status).toBe(401);
  expect(wrongPassword.body).toEqual({
    error: { code: 'UNAUTHORIZED', message: 'Wrong email or password' },
  });
  expect(wrongPassword.headers).not.toHaveProperty('set-cookie');
  expect(unknownEmail.status).toBe(401);
  expect(unknownEmail.text).toBe(wrongPassword.text);
  expect(unknownEmail.headers).not.toHaveProperty('set-cookie');
});

test.each([
  ['a missing email', { email: undefined }, 'email'],
  ['an email that is not a string', { email: 42 }, 'email'],
  ['a missing password', { password: undefined }, 'password'],
  ['a password that is not a string', { password: 12345678 }, 'password'],
])('%s responds 400 naming the field', async (_case, change, field) => {
  const { app } = await buildApp();

  const response = await request(app)
    .post('/sessions')
    .send({ ...credentials, ...change });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'BAD_REQUEST', message: `${field} must be a string` },
  });
});

test('a request without a JSON body responds 400', async () => {
  const { app } = await buildApp();

  const response = await request(app).post('/sessions');

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('BAD_REQUEST');
});

test.each([
  ['shorter than 8 characters', 'short'],
  ['longer than 128 characters', 'x'.repeat(129)],
])('a password %s responds 401, not 400', async (_case, password) => {
  const { app } = await buildApp();

  const response = await request(app)
    .post('/sessions')
    .send({ ...credentials, password });

  expect(response.status).toBe(401);
});

const DAY_MS = 24 * 60 * 60 * 1000;

interface SessionRow {
  token_hash: string;
  employee_id: number;
  expires_at: number;
}

test('the database holds only the token hash, the employee and the expiry', async () => {
  const { app, db } = await buildApp();
  const now = new Date('2030-01-01T12:00:00.000Z');
  vi.setSystemTime(now);
  onTestFinished(() => {
    vi.useRealTimers();
  });

  const response = await request(app).post('/sessions').send(credentials);

  const { token } = readCookie(response);
  expect(response.text).not.toContain(token);
  expect(db.all<SessionRow>(sql`select * from sessions`)).toEqual([
    {
      token_hash: createHash('sha256').update(token).digest('hex'),
      employee_id: response.body.id,
      expires_at: Date.parse('2030-01-08T12:00:00.000Z'),
    },
  ]);
});

test('signing in keeps active sessions and deletes all expired ones', async () => {
  const { app, db } = await buildApp();
  const grace = { email: 'grace@example.com', password: 'nanosecond', name: 'Grace Hopper' };
  await request(app).post('/employees').send(grace);
  const start = Date.parse('2030-01-01T12:00:00.000Z');
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(start);
  await request(app).post('/sessions').send(grace);
  await request(app).post('/sessions').send(credentials);
  vi.setSystemTime(start + 1);
  await request(app).post('/sessions').send(credentials);

  // The first two sessions are exactly seven days old, the third is a millisecond younger.
  vi.setSystemTime(start + 7 * DAY_MS);
  await request(app).post('/sessions').send(credentials);

  const rows = db.all<SessionRow>(sql`select * from sessions order by expires_at`);
  expect(rows.map((row) => row.expires_at)).toEqual([start + 1 + 7 * DAY_MS, start + 14 * DAY_MS]);
});

test("deleting an employee's row deletes their sessions", async () => {
  const { app, db } = await buildApp();
  await request(app).post('/sessions').send(credentials);
  expect(db.all(sql`select * from sessions`)).toHaveLength(1);

  db.run(sql`delete from employees`);

  expect(db.all(sql`select * from sessions`)).toHaveLength(0);
});

test('neither the password nor the token reaches the logs', async () => {
  const { app, db, lines } = await buildApp();
  const signedIn = await request(app).post('/sessions').send(credentials);
  await request(app)
    .post('/sessions')
    .send({ ...credentials, email: 'grace@example.com' });
  await request(app)
    .post('/sessions')
    .send({ ...credentials, email: 42 });
  db.run(
    sql`create trigger fail before insert on sessions begin select raise(abort, 'disk trouble'); end`,
  );
  const failed = await request(app).post('/sessions').send(credentials);

  expect(failed.status).toBe(500);
  // Registration and four sign-in attempts.
  expect(lines).toHaveLength(5);
  expect(lines[4]).toContain('disk trouble');
  expect(lines.join('')).not.toContain(ada.password);
  expect(lines.join('')).not.toContain(readCookie(signedIn).token);
  expect(lines.join('')).not.toContain('scrypt$');
});

/** Signs Ada in and returns the `Cookie` header that carries the session. */
async function signIn(app: ReturnType<typeof createApp>) {
  const response = await request(app).post('/sessions').send(credentials);
  return `session=${readCookie(response).token}`;
}

test('GET /employees/me responds 200 with the signed-in employee', async () => {
  const { app } = await buildApp();
  await request(app)
    .post('/employees')
    .send({ email: 'grace@example.com', password: 'nanosecond', name: 'Grace Hopper' });
  const signedIn = await request(app)
    .post('/sessions')
    .send({ email: 'grace@example.com', password: 'nanosecond' });

  const response = await request(app)
    .get('/employees/me')
    .set('Cookie', `theme=dark; session=${readCookie(signedIn).token}; lang=en`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: signedIn.body.id,
    email: 'grace@example.com',
    name: 'Grace Hopper',
  });
});

const unauthorized = { error: { code: 'UNAUTHORIZED', message: 'A valid session is required' } };

test.each([
  ['no cookie', undefined],
  ['only other cookies', 'theme=dark; mysession=abc'],
  ['an empty token', 'session='],
  ['a malformed token', 'session=%E0%A4%A; ;=;session'],
  ['an unknown token', `session=${'A'.repeat(43)}`],
])('a request with %s responds 401', async (_case, cookie) => {
  const { app } = await buildApp();
  await signIn(app);

  const response = await request(app)
    .get('/employees/me')
    .set(cookie === undefined ? {} : { Cookie: cookie });

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthorized);
});

test('a session ends exactly seven days after sign-in, even if it was used', async () => {
  const { app } = await buildApp();
  const start = Date.parse('2030-01-01T12:00:00.000Z');
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(start);
  const cookie = await signIn(app);

  vi.setSystemTime(start + 7 * DAY_MS - 1);
  const justBefore = await request(app).get('/employees/me').set('Cookie', cookie);
  vi.setSystemTime(start + 7 * DAY_MS);
  const atExpiry = await request(app).get('/employees/me').set('Cookie', cookie);

  expect(justBefore.status).toBe(200);
  expect(justBefore.headers).not.toHaveProperty('set-cookie');
  expect(atExpiry.status).toBe(401);
  expect(atExpiry.body).toEqual(unauthorized);
});

test("two sessions work at once, and deleting one's row ends only that one", async () => {
  const { app, db } = await buildApp();
  const first = await signIn(app);
  const second = await signIn(app);
  const statuses = async () => [
    (await request(app).get('/employees/me').set('Cookie', first)).status,
    (await request(app).get('/employees/me').set('Cookie', second)).status,
  ];
  expect(await statuses()).toEqual([200, 200]);

  const firstHash = createHash('sha256').update(first.slice('session='.length)).digest('hex');
  db.run(sql`delete from sessions where token_hash = ${firstHash}`);

  expect(await statuses()).toEqual([401, 200]);
});

test('without a session, unknown routes and other methods of public paths respond 401', async () => {
  const { app } = await buildApp();

  for (const response of [
    await request(app).get('/missing'),
    await request(app).post('/health'),
    await request(app).get('/employees'),
  ]) {
    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthorized);
  }
});

test('protected routes parse the request body only after the session check', async () => {
  const { app } = await buildApp();
  const cookie = await signIn(app);
  const sendMalformed = () => request(app).post('/missing').set('Content-Type', 'application/json');

  const withoutSession = await sendMalformed().send('{"broken":');
  const withSession = await sendMalformed().set('Cookie', cookie).send('{"broken":');

  expect(withoutSession.status).toBe(401);
  expect(withSession.status).toBe(400);
});

test('signing out responds 204 and ends only the current session', async () => {
  const { app, db } = await buildApp();
  const current = await signIn(app);
  const other = await signIn(app);

  const response = await request(app).delete('/sessions/current').set('Cookie', current);

  expect(response.status).toBe(204);
  expect(response.text).toBe('');
  const withCurrent = await request(app).get('/employees/me').set('Cookie', current);
  const withOther = await request(app).get('/employees/me').set('Cookie', other);
  expect(withCurrent.status).toBe(401);
  expect(withCurrent.body).toEqual(unauthorized);
  expect(withOther.status).toBe(200);
  const otherHash = createHash('sha256').update(other.slice('session='.length)).digest('hex');
  expect(db.all<SessionRow>(sql`select * from sessions`).map((row) => row.token_hash)).toEqual([
    otherHash,
  ]);
});

test.each([
  ['with Secure by default', {}, ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Secure']],
  [
    'without Secure when the app is told so',
    { secureCookies: false },
    ['HttpOnly', 'Path=/', 'SameSite=Lax'],
  ],
])('signing out clears the cookie %s', async (_case, options, expected) => {
  const { app } = await buildApp(options);
  const cookie = await signIn(app);

  const response = await request(app).delete('/sessions/current').set('Cookie', cookie);

  const { token, attributes } = readCookie(response);
  expect(token).toBe('');
  expect([...attributes].sort()).toEqual(
    ['Expires=Thu, 01 Jan 1970 00:00:00 GMT', ...expected].sort(),
  );
});

test('signing out without a valid session responds 401', async () => {
  const { app } = await buildApp();
  const cookie = await signIn(app);
  await request(app).delete('/sessions/current').set('Cookie', cookie);

  const again = await request(app).delete('/sessions/current').set('Cookie', cookie);
  const withoutCookie = await request(app).delete('/sessions/current');

  for (const response of [again, withoutCookie]) {
    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthorized);
  }
});
