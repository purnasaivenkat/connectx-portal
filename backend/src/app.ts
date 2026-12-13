import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import multer from 'multer';
import { env } from './config/env.js';
import { supabaseAdmin } from './config/supabase.js';
import { applicationsRouter } from './modules/applications.routes.js';
import { authRouter } from './modules/auth.routes.js';
import { companiesRouter } from './modules/companies.routes.js';
import { drivesRouter } from './modules/drives.routes.js';
import { emailsRouter } from './modules/emails.routes.js';
import {
  achievementsRouter,
  analyticsRouter,
  calendarRouter,
  guidelinesRouter,
  hackathonsRouter,
  ragRouter,
  settingsRouter,
} from './modules/operations.routes.js';
import { recruitmentRouter } from './modules/recruitment.routes.js';
import { studentsRouter } from './modules/students.routes.js';
import { getActiveEmailProvider } from './services/emailTransport.js';
import { AppError } from './utils/errors.js';

const rateWindows = new Map<string, { count: number; resetAt: number }>();

function makeRateLimiter(bucket: string, maxRequests: number, windowMs: number, message: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (env.nodeEnv === 'test') return next();
    const now = Date.now();
    if (rateWindows.size > 2000) {
      for (const [k, v] of rateWindows.entries()) {
        if (v.resetAt <= now) rateWindows.delete(k);
      }
    }
    const key = `${bucket}:${req.ip || 'unknown'}`;
    const entry = rateWindows.get(key);
    if (!entry || entry.resetAt <= now) {
      rateWindows.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader('RateLimit-Limit', String(maxRequests));
      res.setHeader('RateLimit-Remaining', String(Math.max(0, maxRequests - 1)));
      return next();
    }
    entry.count += 1;
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, maxRequests - entry.count)));
    res.setHeader('RateLimit-Reset', String(retryAfterSec));
    if (entry.count > maxRequests) {
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message,
        requestId: req.requestId,
      });
    }
    return next();
  };
}

const authStrictLimiter = makeRateLimiter(
  'auth-strict',
  25,
  60_000,
  'Too many login or registration attempts. Please wait a minute and retry.'
);
const authSessionLimiter = makeRateLimiter(
  'auth-session',
  120,
  60_000,
  'Too many session verification requests. Please retry shortly.'
);
const publicConfigRateLimiter = makeRateLimiter(
  'public-config',
  120,
  60_000,
  'Too many configuration requests. Please retry shortly.'
);

function authRateLimiter(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/login' || req.path === '/register') {
    return authStrictLimiter(req, res, next);
  }
  return authSessionLimiter(req, res, next);
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    const incoming = req.header('x-request-id');
    const requestId =
      incoming && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        if (env.nodeEnv !== 'production' && env.corsOrigins.includes('*')) {
          callback(null, true);
          return;
        }
        if (env.nodeEnv !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(`Origin ${origin} not allowed by CORS`, 403, 'CORS_BLOCKED'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  if (env.nodeEnv !== 'test') {
    app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  }

  app.get('/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'connectx-portal-backend',
        emailProvider: getActiveEmailProvider(),
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/ready', async (_req, res) => {
    try {
      const { error } = await supabaseAdmin.from('platform_settings').select('id').limit(1);
      if (error) {
        return res.status(503).json({
          success: false,
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database connectivity check failed',
        });
      }
      return res.json({
        success: true,
        data: { status: 'ready', service: 'connectx-portal-backend' },
        timestamp: new Date().toISOString(),
      });
    } catch {
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connectivity check failed',
      });
    }
  });

  const v1 = express.Router();
  v1.use('/auth', authRateLimiter, authRouter);
  v1.use('/students', studentsRouter);
  v1.use('/companies', companiesRouter);
  v1.use('/drives', drivesRouter);
  v1.use('/applications', applicationsRouter);
  v1.use('/recruitment', recruitmentRouter);
  v1.use('/emails', emailsRouter);
  v1.use('/hackathons', hackathonsRouter);
  v1.use('/achievements', achievementsRouter);
  v1.use('/guidelines', guidelinesRouter);
  v1.use('/calendar', calendarRouter);
  v1.use('/analytics', analyticsRouter);
  v1.use('/public-config', publicConfigRateLimiter);
  v1.use('/rag', ragRouter);
  v1.use('/', settingsRouter);

  app.use('/api/v1', v1);

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      code: 'ROUTE_NOT_FOUND',
      message: 'API endpoint not found',
      requestId: req.requestId,
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        success: false,
        code: err.code,
        message: err.message,
        requestId: req.requestId,
        ...(err.details ? { details: err.details } : {}),
      });
    }

    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({
        success: false,
        code: err.code || 'UPLOAD_ERROR',
        message:
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Uploaded file exceeds the 10 MB size limit'
            : env.nodeEnv === 'production'
            ? 'Invalid multipart file upload'
            : err.message,
        requestId: req.requestId,
      });
    }

    if ((err as any)?.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the 5 MB limit',
        requestId: req.requestId,
      });
    }

    if (err instanceof SyntaxError && 'body' in (err as any)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
        requestId: req.requestId,
      });
    }

    const message =
      env.nodeEnv === 'production'
        ? 'An unexpected internal error occurred'
        : err instanceof Error
        ? err.message
        : 'Unexpected server error';
    console.error(`[ConnectX API Error] requestId=${req.requestId}`, err);
    return res.status(500).json({
      success: false,
      code: 'INTERNAL_ERROR',
      message,
      requestId: req.requestId,
    });
  });

  return app;
}
