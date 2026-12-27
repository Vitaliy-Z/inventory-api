import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lte } from 'drizzle-orm';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import type { AppDatabase } from '../db/database.js';
import { employees, sessions } from '../db/schema.js';
import { normalizeEmail } from '../employees/employees.js';
import { verifyPassword } from '../employees/passwords.js';
import { ClientError } from '../errors.js';

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;
const COOKIE_NAME = 'session';

/** Setting and clearing the cookie must use the same attributes, or browsers may keep it. */
function cookieAttributes(secure: boolean) {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/' } satisfies CookieOptions;
}

/** What `requireSession` puts in `res.locals` for the handlers after it. */
export interface SessionLocals {
  employee: Pick<typeof employees.$inferSelect, 'id' | 'email' | 'name'>;
  session: typeof sessions.$inferSelect;
}

/** A handler mounted after `requireSession`. */
export type ProtectedHandler = (
  req: Request,
  res: Response<unknown, SessionLocals>,
) => void | Promise<void>;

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
    res.cookie(COOKIE_NAME, token, {
      ...cookieAttributes(secureCookies),
      maxAge: SESSION_LIFETIME_MS,
    });
    res.status(201).json({ id: employee.id, email: employee.email, name: employee.name });
  };
}

function readSessionToken(req: Request) {
  const prefix = `${COOKIE_NAME}=`;
  return req.headers.cookie
    ?.split(';')
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(prefix))
    ?.slice(prefix.length);
}

/** Lets only requests with a session through. Everything mounted after it is protected. */
export function requireSession(db: AppDatabase): RequestHandler {
  return (req, res, next) => {
    const token = readSessionToken(req);
    const current =
      token &&
      db
        .select({
          employee: { id: employees.id, email: employees.email, name: employees.name },
          session: sessions,
        })
        .from(sessions)
        .innerJoin(employees, eq(employees.id, sessions.employeeId))
        .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
        .get();
    if (!current) {
      throw new ClientError(401, 'A valid session is required');
    }
    Object.assign(res.locals, current satisfies SessionLocals);
    next();
  };
}

/** Ends the session that the request came with. The employee's other sessions stay. */
export function signOutHandler(
  db: AppDatabase,
  { secureCookies }: { secureCookies: boolean },
): ProtectedHandler {
  return (_req, res) => {
    db.delete(sessions).where(eq(sessions.tokenHash, res.locals.session.tokenHash)).run();
    res.clearCookie(COOKIE_NAME, cookieAttributes(secureCookies));
    res.status(204).end();
  };
}
