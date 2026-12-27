import pino, { type DestinationStream, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';

export interface LoggerOptions {
  level: string;
  /** Human-readable output through pino-pretty, a dev dependency. */
  pretty?: boolean;
  destination?: DestinationStream;
}

export function createLogger({ level, pretty = false, destination }: LoggerOptions): Logger {
  return pino(
    {
      level,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      ...(pretty && { transport: { target: 'pino-pretty' } }),
    },
    destination,
  );
}

export function requestLogger(logger: Logger) {
  return pinoHttp({
    logger,
    customLogLevel: (req, res) => {
      if (res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      // Monitoring polls /health constantly; only its failures are worth logging.
      if (req.url === '/health') return 'silent';
      return 'info';
    },
  });
}
