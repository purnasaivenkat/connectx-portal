import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { badRequest } from '../utils/errors.js';

const UuidSchema = z.string().uuid();

export function validateUuidParam(paramName = 'id') {
  return (req: Request, _res: Response, next: NextFunction) => {
    const val = String(req.params[paramName] ?? '');
    if (!UuidSchema.safeParse(val).success) {
      return next(badRequest(`Invalid UUID parameter: ${paramName}`, 'INVALID_UUID'));
    }
    return next();
  };
}
