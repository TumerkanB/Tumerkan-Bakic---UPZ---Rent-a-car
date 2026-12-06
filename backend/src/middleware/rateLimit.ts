import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';

export interface EndpointRateLimitOptions {
  windowMs: number;
  max: number;
  message: string;
  keyGenerator?: (req: Request) => string;
}

/**
 * Extracts an IPv6-safe client IP key using express-rate-limit's helper.
 */
export function getIpRateLimitKey(req: Request): string {
  return ipKeyGenerator(req.ip || req.socket?.remoteAddress || '127.0.0.1');
}

/**
 * Keys authenticated upload requests per user/client identity so shared branch
 * NATs do not throttle unrelated users, falling back to normalized IP.
 */
export function getActorOrIpRateLimitKey(req: Request): string {
  if (req.client?.clientID) {
    return `client:${req.client.clientID}`;
  }
  if (req.user?.userID) {
    return `staff:${req.user.userID}`;
  }
  return `ip:${getIpRateLimitKey(req)}`;
}

/**
 * Builds a standardized JSON 429 rate-limiter middleware with RateLimit-* headers.
 */
export function createEndpointRateLimiter(options: EndpointRateLimitOptions) {
  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(options.keyGenerator ? { keyGenerator: options.keyGenerator } : {}),
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: options.message,
      },
    },
  });
}

export function createLoginLimiter(max = 30) {
  return createEndpointRateLimiter({
    windowMs: 15 * 60 * 1000,
    max,
    message: 'Too many login attempts, please try again later',
  });
}

export function createRegistrationLimiter(max = 10) {
  return createEndpointRateLimiter({
    windowMs: 15 * 60 * 1000,
    max,
    message: 'Too many registration attempts, please try again later',
  });
}

export function createAvailabilityCheckLimiter(max = 60) {
  return createEndpointRateLimiter({
    windowMs: 15 * 60 * 1000,
    max,
    message: 'Too many availability checks, please slow down and try again later',
  });
}

export function createPasswordResetLimiter(max = env.nodeEnv === 'test' ? 500 : 15) {
  return createEndpointRateLimiter({
    windowMs: 15 * 60 * 1000,
    max,
    message: 'Too many password reset requests, please try again later',
  });
}

export function createUploadLimiter(max = 40) {
  return createEndpointRateLimiter({
    windowMs: 15 * 60 * 1000,
    max,
    keyGenerator: getActorOrIpRateLimitKey,
    message: 'Too many file uploads, please try again later',
  });
}
