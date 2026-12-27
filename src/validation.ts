import { ClientError } from './errors.js';

/** Returns the text trimmed, or responds 400 naming the field. */
export function parseText(value: unknown, field: string, maxLength: number) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!hasLength(text, 1, maxLength)) {
    throw new ClientError(400, `${field} must be a string of 1 to ${maxLength} characters`);
  }
  return text;
}

/** Returns the id from a path. A malformed one counts as one that does not exist: responds 404. */
export function parseId(value: unknown, resource: 'Product' | 'Movement') {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || String(id) !== value) {
    throw new ClientError(404, `${resource} not found`);
  }
  return id;
}

/** Counts Unicode code points, so an emoji such as 🔑 is one character. */
export function hasLength(value: string, min: number, max: number) {
  const { length } = [...value];
  return length >= min && length <= max;
}
