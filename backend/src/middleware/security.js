import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { body, validationResult } from 'express-validator';
import AuditLog from '../models/AuditLog.js';
import logger from '../config/logger.js';
import { validateJWTConfig, validateRedisConfig } from '../config/validation.js';

// Helmet configuration
export const helmetConfig = helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginOpenerPolicy: false,
  crossOriginEmbedderPolicy: false,
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
  referrerPolicy: { policy: 'no-referrer' },
  noSniff: true,
  xssFilter: true,
  hidePoweredBy: true,
  frameguard: { action: 'deny' },
});

// Validate security configuration on load
if (process.env.NODE_ENV === 'production') {
  try {
    validateJWTConfig();
    validateRedisConfig();
  } catch (error) {
    logger.error('Security configuration validation failed:', error.message);
  }
}

// ─── Global API rate limiting ──────────────────────────────────────────────
// This is a coarse DoS guard, NOT a per-user quota. The SPA fires many
// concurrent requests per screen and calls /api/v1/auth/me on every app load,
// so a low cap logs legitimate users out with 429s. Rules:
//   • RATE_LIMIT_ENABLED=false        -> disable the global limiter entirely
//   • RATE_LIMIT_MAX=0                -> same as disabled
//   • RATE_LIMIT_MAX=N                -> cap N requests / window / IP
// Legacy/misconfigured low values (e.g. 100 from older env files) are raised
// to MIN_SAFE_MAX so a stale deployment secret cannot break the app. Set
// RATE_LIMIT_STRICT=true if you really want the exact low value.
const rateLimitWindowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX = 10000;
const MIN_SAFE_RATE_LIMIT_MAX = 10000;
const configuredRateLimitMax = parseInt(process.env.RATE_LIMIT_MAX, 10);
const rateLimitStrict = process.env.RATE_LIMIT_STRICT === 'true';
const rateLimitDisabled =
  process.env.RATE_LIMIT_ENABLED === 'false' || configuredRateLimitMax === 0;

const effectiveRateLimitMax =
  Number.isFinite(configuredRateLimitMax) && configuredRateLimitMax > 0
    ? rateLimitStrict
      ? configuredRateLimitMax
      : Math.max(configuredRateLimitMax, MIN_SAFE_RATE_LIMIT_MAX)
    : DEFAULT_RATE_LIMIT_MAX;

if (rateLimitDisabled) {
  logger.warn('[RATE_LIMIT] Global API limiter is DISABLED (RATE_LIMIT_ENABLED=false / RATE_LIMIT_MAX=0)');
} else {
  logger.info(
    `[RATE_LIMIT] Global API limiter: ${effectiveRateLimitMax} requests / ${Math.round(
      rateLimitWindowMs / 60000
    )} min per IP`
  );
}

export const limiter = rateLimit({
  windowMs: rateLimitWindowMs,
  max: effectiveRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  // Skip paths that are polled constantly or are machine-to-machine.
  skip: (req) => {
    if (rateLimitDisabled) return true;
    if (req.method === 'OPTIONS') return true;

    const path = req.originalUrl || req.path;
    // Connector ingest is machine-to-machine — must not be rate-limited
    if (path.startsWith('/api/v1/tally-connect/ingest')) return true;
    // Health endpoints
    if (path === '/health' || path === '/ready' || path === '/live') return true;
    // Session probe: called on every SPA load/hydrate. Never count it, or a
    // single user can exhaust their own quota just by navigating/refreshing.
    if (path.startsWith('/api/v1/auth/me')) return true;
    return false;
  },
  // Return the JSON shape the frontend interceptor expects.
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((new Date(resetTime).getTime() - Date.now()) / 1000))
      : Math.ceil(rateLimitWindowMs / 1000);
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    res.setHeader('Retry-After', retryAfterSeconds);
    return res.status(429).json({
      success: false,
      error: 'RATE_LIMITED',
      code: 'RATE_LIMITED',
      message: `Too many requests. Please wait about ${minutes} minute${
        minutes === 1 ? '' : 's'
      } and try again.`,
      retryAfter: retryAfterSeconds,
    });
  },
});

function authRateLimitKey(req) {
  const email = String(req.body?.email || '')
    .trim()
    .toLowerCase();
  return email ? `${req.ip}:${email}` : req.ip;
}

// Password login — tighter cap (brute-force protection)
export const authPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.AUTH_PASSWORD_RATE_LIMIT_MAX, 10) || 50,
  keyGenerator: authRateLimitKey,
  message: {
    success: false,
    error: 'RATE_LIMITED',
    code: 'RATE_LIMITED',
    message: 'Too many login attempts. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: (req) => false,
});

export const authSignupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.AUTH_SIGNUP_RATE_LIMIT_MAX, 10) || 20,
  keyGenerator: authRateLimitKey,
  message: {
    success: false,
    error: 'RATE_LIMITED',
    code: 'RATE_LIMITED',
    message: 'Too many signup attempts. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: (req) => false,
});

/** @deprecated use authPasswordLimiter */
export const authLimiter = authPasswordLimiter;

// Legacy exports for backward compatibility
export const apiLimiter = limiter;

// Input validation helper
export const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      errors: errors.array().map(err => ({
        field: err.param,
        message: err.msg,
      })),
    });
  }
  next();
};

// Sanitize input (remove potential XSS)
export const sanitizeInput = (req, res, next) => {
  const XSS_PATTERNS = [
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    /javascript\s*:/gi,
    /on\w+\s*=\s*["'][^"']*["']/gi,
    /<iframe\b[^>]*>/gi,
    /<object\b[^>]*>/gi,
    /<embed\b[^>]*>/gi,
    /<form\b[^>]*>/gi,
  ];

  const sanitize = (obj) => {
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        obj[key] = obj[key].trim();
        for (const pattern of XSS_PATTERNS) {
          obj[key] = obj[key].replace(pattern, '');
        }
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        sanitize(obj[key]);
      }
    }
  };
  
  if (req.body) sanitize(req.body);
  if (req.query) sanitize(req.query);
  if (req.params) sanitize(req.params);
  
  next();
};

// Audit logger middleware
export const auditLogger = (action, entityType) => {
  return async (req, res, next) => {
    // Store original json method
    const originalJson = res.json.bind(res);
    
    res.json = function(data) {
      // Log after successful response
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const entityId = data?.data?._id || data?.data?.id || req.params?.id || 'unknown';
        
        AuditLog.create({
          action,
          entityType,
          entityId: String(entityId),
          userId: req.user?._id,
          ipAddress: req.ip || req.connection.remoteAddress,
          userAgent: req.get('user-agent'),
          changes: req.body,
          metadata: {
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
          },
        }).catch(err => logger.error('Audit log error:', err));
      }
      
      return originalJson(data);
    };
    
    next();
  };
};

// Watermark middleware (adds traceable header)
export const watermark = (req, res, next) => {
  const watermarkId = `ARTHA-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  res.setHeader('X-Artha-Trace-Id', watermarkId);
  req.traceId = watermarkId;
  next();
};