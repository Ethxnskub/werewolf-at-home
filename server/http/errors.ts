import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { StorageNotConfiguredError } from '../db.js';

/** Ends a request with a code that the app turns into a message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export function fail(status: number, code: string, details?: Record<string, unknown>): never {
  throw new HttpError(status, code, details);
}

/** Lets a route be async, and end early with `fail`. */
export function route(handler: (req: Request, res: Response) => Promise<void> | void): RequestHandler {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res))
      .catch(next);
  };
}

export function handleErrors(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.code, ...error.details });
    return;
  }
  console.error(error);
  if (res.headersSent) return;
  if (error instanceof StorageNotConfiguredError) res.status(503).json({ error: 'storage_not_configured' });
  else res.status(500).json({ error: 'internal_error' });
}
