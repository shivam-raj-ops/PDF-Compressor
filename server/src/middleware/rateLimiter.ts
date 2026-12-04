import rateLimit from 'express-rate-limit';

export const compressRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many compression requests. Please wait a minute and retry.' },
});
