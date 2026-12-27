import { STATUS_CODES } from 'node:http';
import type { ErrorRequestHandler, RequestHandler, Response } from 'express';

function sendError(res: Response, status: number, message: string) {
  // Codes follow the HTTP reason phrase, e.g. 404 -> NOT_FOUND.
  const code = (STATUS_CODES[status] ?? 'Error').toUpperCase().replace(/[^A-Z]+/g, '_');
  res.status(status).json({ error: { code, message } });
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'Route not found');
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  // pino-http logs this error together with the request.
  res.err = error;

  if (res.headersSent) {
    next(error);
    return;
  }

  // Express and its body parser mark client errors with a 4xx status and expose: true.
  if (error?.expose === true && error.status >= 400 && error.status < 500) {
    const malformedJson = error.type === 'entity.parse.failed';
    sendError(res, error.status, malformedJson ? 'Malformed JSON in request body' : error.message);
    return;
  }

  sendError(res, 500, 'Internal server error');
};
