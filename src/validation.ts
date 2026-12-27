import { ClientError } from './errors.js';

/** Returns the text trimmed, or responds 400 naming the field. */
export function parseText(value: unknown, field: string, maxLength: number) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!hasLength(text, 1, maxLength)) {
    throw new ClientError(400, `${field} must be a string of 1 to ${maxLength} characters`);
  }
  return text;
}

/** Counts Unicode code points, so an emoji such as 🔑 is one character. */
export function hasLength(value: string, min: number, max: number) {
  const { length } = [...value];
  return length >= min && length <= max;
}
