import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { createLogger } from './logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function readConfig() {
  try {
    return loadConfig(process.env);
  } catch (error) {
    // The logger needs a valid config, so report this one directly.
    console.error(`Invalid configuration: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

const config = readConfig();
const logger = createLogger({
  level: config.logLevel,
  pretty: process.env.NODE_ENV === 'development',
});
const db = openDatabase(config.databasePath);

const server = createApp({ db, logger, secureCookies: config.secureCookies }).listen(
  config.port,
  (error) => {
    if (error) {
      logger.fatal({ err: error }, 'Server failed to start');
      db.$client.close();
      process.exitCode = 1;
      return;
    }
    logger.info({ port: config.port }, 'Server started');
  },
);

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Shutting down');
  // Waits for active requests; the timeout drops connections that never finish.
  server.close(() => {
    db.$client.close();
    logger.info('Server stopped');
  });
  setTimeout(() => server.closeAllConnections(), SHUTDOWN_TIMEOUT_MS).unref();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
