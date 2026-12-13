export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 500,
    code = 'INTERNAL_ERROR',
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, code = 'VALIDATION_ERROR', details?: Record<string, unknown>) {
  return new AppError(message, 400, code, details);
}

export function unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
  return new AppError(message, 401, code);
}

export function forbidden(message = 'Insufficient permissions', code = 'FORBIDDEN') {
  return new AppError(message, 403, code);
}

export function notFound(message = 'Resource not found', code = 'NOT_FOUND') {
  return new AppError(message, 404, code);
}

export function conflict(message: string, code = 'CONFLICT') {
  return new AppError(message, 409, code);
}
