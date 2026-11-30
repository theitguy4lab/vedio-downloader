import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import rateLimit from 'express-rate-limit';

describe('Production Rate Limiting Hardening Tests', () => {
  it('should block requests that exceed rate limit window with 429 Too Many Requests', async () => {
    const testApp = express();

    const limiter = rateLimit({
      windowMs: 1000,
      max: 2,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests',
        },
      },
    });

    testApp.use('/test-rate-limit', limiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    // 1st request - 200 OK
    const res1 = await request(testApp).get('/test-rate-limit');
    expect(res1.status).toBe(200);

    // 2nd request - 200 OK
    const res2 = await request(testApp).get('/test-rate-limit');
    expect(res2.status).toBe(200);

    // 3rd request - Exceeded -> 429
    const res3 = await request(testApp).get('/test-rate-limit');
    expect(res3.status).toBe(429);
    expect(res3.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('should include standard rate limit headers on response', async () => {
    const testApp = express();
    const limiter = rateLimit({
      windowMs: 60000,
      max: 50,
      standardHeaders: true,
      legacyHeaders: false,
    });

    testApp.use('/test-headers', limiter, (_req, res) => {
      res.status(200).json({ success: true });
    });

    const res = await request(testApp).get('/test-headers');
    expect(res.status).toBe(200);
    expect(res.headers['ratelimit-limit']).toBe('50');
    expect(res.headers['ratelimit-remaining']).toBe('49');
  });
});
