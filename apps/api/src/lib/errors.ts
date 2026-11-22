import type { ApiError, ApiErrorCode } from '@averoverse/protocol';

/**
 * HTTP errors as values.
 *
 * A handler throws `HttpError`; the single error middleware turns it into the
 * `apiErrorSchema` body. Nothing else is allowed to build an error response by
 * hand, which is how the client gets one shape for every failure.
 */

/** Status codes this API is allowed to return. Narrow on purpose. */
export type HttpStatus = 400 | 401 | 403 | 404 | 409 | 429 | 500 | 501 | 503;

const STATUS_BY_CODE: Record<ApiErrorCode, HttpStatus> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  not_implemented: 501,
  feature_disabled: 503,
  internal: 500,
};

export class HttpError extends Error {
  readonly code: ApiErrorCode;
  readonly status: HttpStatus;

  constructor(code: ApiErrorCode, message: string, status?: HttpStatus) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
    this.status = status ?? STATUS_BY_CODE[code];
  }
}

export function apiErrorBody(code: ApiErrorCode, message: string, requestId?: string): ApiError {
  return {
    error: {
      code,
      message,
      ...(requestId ? { requestId } : {}),
    },
  };
}

export function badRequest(message: string): HttpError {
  return new HttpError('bad_request', message);
}

export function unauthorized(message = 'session required'): HttpError {
  return new HttpError('unauthorized', message);
}

export function forbidden(message = 'forbidden'): HttpError {
  return new HttpError('forbidden', message);
}

export function featureDisabled(feature: string): HttpError {
  return new HttpError('feature_disabled', `feature "${feature}" is disabled in this deployment`);
}
