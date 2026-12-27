import type { RequestHandler } from 'express';
import type { AppDatabase } from '../db/database.js';
import { employees } from '../db/schema.js';
import { ClientError } from '../errors.js';
import type { ProtectedHandler } from '../sessions/sessions.js';
import { hashPassword } from './passwords.js';

const MAX_EMAIL_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseRegistration(body: unknown) {
  const { email, password, name } = (body ?? {}) as Record<string, unknown>;
  return {
    email: parseEmail(email),
    password: parseNewPassword(password),
    name: parseName(name),
  };
}

/** Emails are stored and looked up in this form. */
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function parseEmail(value: unknown) {
  const email = typeof value === 'string' ? normalizeEmail(value) : '';
  // The length check comes first: the pattern is slow on very long input.
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    throw new ClientError(400, 'email must be a valid email address');
  }
  return email;
}

function parseNewPassword(value: unknown) {
  if (typeof value !== 'string' || !hasLength(value, 8, 128)) {
    throw new ClientError(400, 'password must be a string of 8 to 128 characters');
  }
  return value;
}

function parseName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!hasLength(name, 1, 100)) {
    throw new ClientError(400, 'name must be a string of 1 to 100 characters');
  }
  return name;
}

/** Counts Unicode code points, so an emoji such as 🔑 is one character. */
export function hasLength(value: string, min: number, max: number) {
  const { length } = [...value];
  return length >= min && length <= max;
}

export function registerHandler(db: AppDatabase): RequestHandler {
  return async (req, res) => {
    const { email, password, name } = parseRegistration(req.body);
    const passwordHash = await hashPassword(password);

    const employee = db
      .insert(employees)
      .values({ email, name, passwordHash })
      .onConflictDoNothing({ target: employees.email })
      .returning({ id: employees.id, email: employees.email, name: employees.name })
      .get();
    if (!employee) {
      throw new ClientError(409, 'email is already registered');
    }

    res.status(201).json(employee);
  };
}

export const currentEmployeeHandler: ProtectedHandler = (_req, res) => {
  res.json(res.locals.employee);
};
