import { describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { seedAll } from '../src/utils/seedData.js';

const app = createApp();

async function adminToken() {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@onlinechasmewala.com', password: 'Admin@123' });
  return res.body.data.accessToken;
}

describe('Bulk lens package sync', () => {
  beforeEach(async () => {
    await seedAll();
  });

  it('rejects non-admin users', async () => {
    const res = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .send({ packageId: 'germany-blu-plus' });
    expect(res.status).toBe(401);
  });

  it('enables a lens package on restricted frames without modifying empty-list frames', async () => {
    const token = await adminToken();
    const [cats, brands] = await Promise.all([
      request(app).get('/api/v1/categories'),
      request(app).get('/api/v1/brands'),
    ]);
    const eyeCat = cats.body.data.find((c) => c.slug === 'eyeglasses') || cats.body.data[0];
    const brandId = brands.body.data[0]._id;

    const [restricted, unrestricted] = await Promise.all([
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Restricted Bulk Frame',
          sku: 'BULK-RESTR-1',
          description: 'Restricted lens packages frame for bulk enable test.',
          price: 1200,
          mrp: 1800,
          category: eyeCat._id,
          brand: brandId,
          images: ['https://example.com/frame.jpg'],
          availableLensPackages: ['anti-glare'],
        }),
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Unrestricted Bulk Frame',
          sku: 'BULK-UNRESTR-1',
          description: 'Unrestricted lens packages frame for bulk enable test.',
          price: 1200,
          mrp: 1800,
          category: eyeCat._id,
          brand: brandId,
          images: ['https://example.com/frame.jpg'],
          availableLensPackages: [],
        }),
    ]);

    const res = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${token}`)
      .send({ packageId: 'germany-blu-plus' });

    expect(res.status).toBe(200);
    expect(res.body.data.updatedCount).toBeGreaterThanOrEqual(1);

    const [restrictedAfter, unrestrictedAfter] = await Promise.all([
      request(app).get(`/api/v1/products/${restricted.body.data.slug}`),
      request(app).get(`/api/v1/products/${unrestricted.body.data.slug}`),
    ]);

    expect(restrictedAfter.body.data.availableLensPackages).toEqual([
      'anti-glare',
      'germany-blu-plus',
    ]);
    expect(unrestrictedAfter.body.data.availableLensPackages).toEqual([]);
  });
});
