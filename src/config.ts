import pino from 'pino';

const LOG_LEVELS = [...Object.keys(pino.levels.values), 'silent'];

/** Reads settings from environment variables. Unset and empty values fall back to defaults. */
export function loadConfig(env: NodeJS.ProcessEnv) {
  const port = env.PORT || '3000';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error(`PORT must be an integer from 1 to 65535, got "${port}"`);
  }

  const logLevel = env.LOG_LEVEL || 'info';
  if (!LOG_LEVELS.includes(logLevel)) {
    throw new Error(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}, got "${logLevel}"`);
  }

  return {
    port: Number(port),
    databasePath: env.DATABASE_PATH || './data/inventory.db',
    logLevel,
    secureCookies: env.NODE_ENV !== 'development',
  };
}
