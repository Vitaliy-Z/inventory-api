import { createHash, randomBytes } from 'node:crypto';
import { eq, lte } from 'drizzle-orm';
import type { RequestHandler } from 'express';
import type { AppDatabase } from '../db/database.js';
import { employees, sessions } from '../db/schema.js';
import { normalizeEmail } from '../employees/employees.js';
import { verifyPassword } from '../employees/passwords.js';
import { ClientError } from '../errors.js';

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;

function parseCredentials(body: unknown) {
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== 'string') {
    throw new ClientError(400, 'email must be a string');
  }
  if (typeof password !== 'string') {
    throw new ClientError(400, 'password must be a string');
  }
  return { email: normalizeEmail(email), password };
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/** Starts a session, deletes all expired ones and returns the new token, which is not stored. */
function startSession(db: AppDatabase, employeeId: number) {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_LIFETIME_MS);
  db.delete(sessions)
    .where(lte(sessions.expiresAt, new Date(now)))
    .run();
  db.insert(sessions)
    .values({ tokenHash: hashToken(token), employeeId, expiresAt })
    .run();
  return token;
}

export function signInHandler(
  db: AppDatabase,
  { secureCookies }: { secureCookies: boolean },
): RequestHandler {
  return async (req, res) => {
    const { email, password } = parseCredentials(req.body);
    const employee = db.select().from(employees).where(eq(employees.email, email)).get();
    const passwordMatches = await verifyPassword(password, employee?.passwordHash);
    if (!employee || !passwordMatches) {
      throw new ClientError(401, 'Wrong email or password');
    }

    const token = startSession(db, employee.id);
    res.cookie('session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies,
      path: '/',
      maxAge: SESSION_LIFETIME_MS,
    });
    res.status(201).json({ id: employee.id, email: employee.email, name: employee.name });
  };
}
