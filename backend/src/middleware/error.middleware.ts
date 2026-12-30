import type { ErrorRequestHandler, Request, Response } from 'express';
import logger = require('../utils/logger');

interface AppErrorLike {
  code?: string;
  statusCode?: number;
  status?: number;
  apiCode?: string;
  message?: string;
}

function errorLike(err: unknown): AppErrorLike {
  if (err instanceof Error) return err as Error & AppErrorLike;
  if (typeof err === 'object' && err !== null) return err as AppErrorLike;
  return { message: String(err) };
}

export function notFound(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.originalUrl} not found` },
  });
}

export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  logger.error(err);
  const appError = errorLike(err);

  if (appError.code === '23505') {
    res.status(409).json({
      success: false,
      error: { code: 'CONFLICT', message: 'A record with these details already exists' },
    });
    return;
  }

  if (appError.code === '23503') {
    res.status(400).json({
      success: false,
      error: { code: 'BAD_REQUEST', message: 'Referenced record does not exist' },
    });
    return;
  }

  // PostgreSQL RAISE EXCEPTION uses P0001. VidyaSetu uses database triggers
  // only as final domain-governance boundaries (for example OER licence and
  // attribution approval), so expose those as validation failures rather than
  // misleading HTTP 500 server errors.
  if (appError.code === 'P0001') {
    res.status(400).json({
      success: false,
      error: { code: 'BAD_REQUEST', message: appError.message || 'Database governance validation failed' },
    });
    return;
  }

  if (appError.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ success: false, error: { code: 'FILE_TOO_LARGE', message: 'Introduction videos must be 250 MB or smaller.' } });
    return;
  }

  const status = appError.statusCode || appError.status || 500;
  const isServerError = status >= 500;
  const isServiceUnavailable = status === 503;
  const message = process.env.NODE_ENV === 'production' && isServerError
    ? isServiceUnavailable
      ? appError.apiCode === 'OTP_SMS_UNAVAILABLE'
        ? 'OTP SMS service is temporarily unavailable. Please try again shortly.'
        : (appError.apiCode === 'MEDIA_STORAGE_CREDENTIALS_INVALID' || appError.apiCode === 'LEARNING_MEDIA_STORAGE_UNAVAILABLE')
          ? appError.message || 'Media storage is unavailable. Check configuration and retry.'
        : 'The requested service is temporarily unavailable. Please try again shortly.'
      : 'Internal server error'
    : appError.message || 'Internal server error';
  const code = appError.apiCode
    || (status === 400 ? 'BAD_REQUEST'
      : status === 401 ? 'UNAUTHORIZED'
        : status === 403 ? 'FORBIDDEN'
          : status === 404 ? 'NOT_FOUND'
            : status === 409 ? 'CONFLICT'
              : status === 503 ? 'SERVICE_UNAVAILABLE'
                : 'SERVER_ERROR');

  res.status(status).json({
    success: false,
    error: { code, message },
  });
};
