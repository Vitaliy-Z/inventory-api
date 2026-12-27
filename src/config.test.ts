import { expect, test } from 'vitest';
import { loadConfig } from './config.js';

test.each([
  ['unset', undefined, true],
  ['empty', '', true],
  ['production', 'production', true],
  ['test', 'test', true],
  ['development', 'development', false],
])(
  'the session cookie is secure unless NODE_ENV is development: %s',
  (_case, nodeEnv, expected) => {
    expect(loadConfig({ NODE_ENV: nodeEnv }).secureCookies).toBe(expected);
  },
);
