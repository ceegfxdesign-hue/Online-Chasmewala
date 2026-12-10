import { describe, it, expect } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /api/v1/health', () => {
  it('returns a healthy status and skips global rate limiting', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data).not.toHaveProperty('uptime');
    expect(res.body.data).not.toHaveProperty('db');
    expect(res.headers['ratelimit-limit']).toBeUndefined();
  });

  it('skips global rate limiting for product and lens media endpoints', async () => {
    const [productMedia, lensMedia] = await Promise.all([
      request(app).get('/api/v1/products/media/invalid/0'),
      request(app).get('/api/v1/lens-media/invalid'),
    ]);
    expect(productMedia.headers['ratelimit-limit']).toBeUndefined();
    expect(lensMedia.headers['ratelimit-limit']).toBeUndefined();
  });
});

describe('unknown routes', () => {
  it('returns a 404 envelope', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
