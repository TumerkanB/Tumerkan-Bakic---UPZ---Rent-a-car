import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Creates a strict IP rate limiter for password-reset endpoints while permitting
 * test suite bursts when running with NODE_ENV=test.
 */
export function createPasswordResetLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.nodeEnv === 'test' ? 500 : 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many password reset requests, please try again later',
      },
    },
  });
}
