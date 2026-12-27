import { STATUS_CODES } from 'node:http';
import type { ErrorRequestHandler, RequestHandler, Response } from 'express';

/** An error whose message is safe to send to the client. */
export class ClientError extends Error {
  readonly expose = true;

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendError(res: Response, status: number, message: string) {
  // Codes follow the HTTP reason phrase, e.g. 404 -> NOT_FOUND.
  const code = (STATUS_CODES[status] ?? 'Error').toUpperCase().replace(/[^A-Z]+/g, '_');
  res.status(status).json({ error: { code, message } });
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'Route not found');
};

/** Replaces errors from Express and its body parser that need another response. */
function replaceFrameworkError(error: Parameters<ErrorRequestHandler>[0]) {
  // The body parser's error quotes the request body, which may hold a password.
  if (error?.type === 'entity.parse.failed') {
    return new ClientError(400, 'Malformed JSON in request body');
  }
  // The router fails to decode a path parameter such as %ZZ, so the path leads nowhere.
  if (error?.status === 400 && error instanceof URIError) {
    return new ClientError(404, 'Route not found');
  }
  return error;
}

export const errorHandler: ErrorRequestHandler = (originalError, _req, res, next) => {
  const error = replaceFrameworkError(originalError);

  // pino-http logs this error together with the request.
  res.err = error;

  if (res.headersSent) {
    next(error);
    return;
  }

  // ClientError, Express and its body parser mark client errors with a 4xx status and expose: true.
  if (error?.expose === true && error.status >= 400 && error.status < 500) {
    sendError(res, error.status, error.message);
    return;
  }

  sendError(res, 500, 'Internal server error');
};
