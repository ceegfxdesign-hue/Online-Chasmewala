import { describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { seedAll } from '../src/utils/seedData.js';
import {
  brandRepository,
  categoryRepository,
  orderRepository,
  productRepository,
  returnRepository,
  userRepository,
} from '../src/repositories/index.js';
import { ORDER_STATUS, PAYMENT_STATUS, RETURN_STATUS, ROLES } from '../src/constants/index.js';

const app = createApp();

async function login(email, password) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return res.body.data.accessToken;
}

describe('Admin Search and Returns Status Filter APIs', () => {
  let adminToken;
  let userToken;
  let demoUser;
  let secondaryUser;
  let rayBrand;
  let eyeglassesCategory;
  let contactCategory;

  beforeEach(async () => {
    await seedAll();
    adminToken = await login('admin@onlinechasmewala.com', 'Admin@123');
    userToken = await login('demo@onlinechasmewala.com', 'Demo@123');

    demoUser = await userRepository.findOne({ email: 'demo@onlinechasmewala.com' });
    demoUser.phone = '9876543210';
    await demoUser.save();

    secondaryUser = await userRepository.create({
      name: 'Priya Sharma',
      email: 'priya.sharma@example.com',
      phone: '+91 9123456789',
      password: 'Password@123',
      role: ROLES.USER,
      isActive: false,
    });

    eyeglassesCategory = await categoryRepository.findOne({ slug: 'eyeglasses' });
    contactCategory = await categoryRepository.findOne({ slug: 'contact-lenses' });
    if (!contactCategory) {
      contactCategory = await categoryRepository.create({
        name: 'Contact Lenses',
        slug: 'contact-lenses',
        isActive: true,
      });
    }

    const existingBrands = await brandRepository.find({}, { lean: true });
    rayBrand = existingBrands[0];
  });

  const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });
  const asUser = () => ({ Authorization: `Bearer ${userToken}` });

  it('extends GET /api/v1/brands for admin inactive brands, search, and status filter without bypassing auth', async () => {
    const dormant = await brandRepository.create({
      name: 'Dormant Optics',
      isActive: false,
      order: 99,
    });

    // Public request excludes inactive brands
    const publicList = await request(app).get('/api/v1/brands');
    expect(publicList.status).toBe(200);
    expect(publicList.body.data.some((b) => b._id === String(dormant._id))).toBe(false);

    // Unauthenticated or non-admin includeInactive=true is rejected
    const anonAdminScope = await request(app).get('/api/v1/brands?includeInactive=true');
    expect(anonAdminScope.status).toBe(401);
    const userAdminScope = await request(app).get('/api/v1/brands?includeInactive=true').set(asUser());
    expect(userAdminScope.status).toBe(403);

    // Admin sees all brands by default with includeInactive=true
    const adminAll = await request(app).get('/api/v1/brands?includeInactive=true').set(asAdmin());
    expect(adminAll.status).toBe(200);
    expect(adminAll.headers['cache-control']).toBe('no-store');
    expect(adminAll.body.data.some((b) => b._id === String(dormant._id))).toBe(true);

    // Search + isActive=false filter
    const inactiveSearch = await request(app)
      .get('/api/v1/brands?includeInactive=true&isActive=false&search=dormant')
      .set(asAdmin());
    expect(inactiveSearch.status).toBe(200);
    expect(inactiveSearch.body.data.map((b) => b._id)).toEqual([String(dormant._id)]);

    // Active filter excludes inactive brand
    const activeSearch = await request(app)
      .get('/api/v1/brands?includeInactive=true&isActive=true&search=dormant')
      .set(asAdmin());
    expect(activeSearch.status).toBe(200);
    expect(activeSearch.body.data).toEqual([]);
  });

  it('searches admin orders by order ID, customer name, email, phone, and preserves existing status filter + pagination', async () => {
    const product = await productRepository.findOne({ isActive: true });

    const order1 = await orderRepository.create({
      orderNumber: 'OC-ALPHA-100001',
      user: demoUser._id,
      items: [{ product: product._id, name: product.name, quantity: 1, price: product.price }],
      shippingAddress: {
        fullName: 'Aarav Mehta',
        phone: '9988776655',
        line1: '10 Residency Rd',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560025',
      },
      pricing: { subtotal: product.price, total: product.price },
      payment: { method: 'upi', status: PAYMENT_STATUS.PAID },
      status: ORDER_STATUS.DELIVERED,
    });

    const order2 = await orderRepository.create({
      orderNumber: 'OC-BETA-200002',
      user: secondaryUser._id,
      items: [{ product: product._id, name: product.name, quantity: 1, price: product.price }],
      shippingAddress: {
        fullName: 'Priya Checkout',
        phone: '+91-8877665544',
        line1: '22 Park St',
        city: 'Kolkata',
        state: 'WB',
        pincode: '700016',
      },
      pricing: { subtotal: product.price, total: product.price },
      payment: { method: 'cod', status: PAYMENT_STATUS.PENDING },
      status: ORDER_STATUS.CONFIRMED,
    });

    const all = await request(app).get('/api/v1/admin/orders').set(asAdmin());
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(2);

    const byOrderNumber = await request(app).get('/api/v1/admin/orders?search=alpha-100').set(asAdmin());
    expect(byOrderNumber.body.data.map((o) => o._id)).toEqual([String(order1._id)]);

    const byShippingName = await request(app).get('/api/v1/admin/orders?search=aarav').set(asAdmin());
    expect(byShippingName.body.data.map((o) => o._id)).toEqual([String(order1._id)]);

    const byEmail = await request(app).get('/api/v1/admin/orders?search=PRIYA.SHARMA@example').set(asAdmin());
    expect(byEmail.body.data.map((o) => o._id)).toEqual([String(order2._id)]);

    const byPhone = await request(app)
      .get(`/api/v1/admin/orders?search=${encodeURIComponent('+91-887766')}`)
      .set(asAdmin());
    expect(byPhone.body.data.map((o) => o._id)).toEqual([String(order2._id)]);

    const byStatus = await request(app).get('/api/v1/admin/orders?status=confirmed').set(asAdmin());
    expect(byStatus.body.data.map((o) => o._id)).toEqual([String(order2._id)]);

    const badStatus = await request(app).get('/api/v1/admin/orders?status=invalid_status').set(asAdmin());
    expect(badStatus.status).toBe(422);
  });

  it('lists all admin products by default and searches across name, SKU, brand, and category', async () => {
    const baseline = await request(app).get('/api/v1/products/admin?limit=100').set(asAdmin());
    expect(baseline.status).toBe(200);
    const baselineCount = baseline.body.data.length;
    expect(baselineCount).toBeGreaterThan(0);

    const customBrand = await brandRepository.create({ name: 'Boutique Optics', isActive: true });
    const frame = await productRepository.create({
      name: 'Obsidian Test Frame',
      sku: 'OBS-TST-001',
      description: 'Test frame description for admin search',
      price: 1999,
      mrp: 2499,
      category: eyeglassesCategory._id,
      brand: customBrand._id,
      images: ['https://example.com/frame.jpg'],
      stock: 5,
      isActive: false,
    });

    const allAfter = await request(app).get('/api/v1/products/admin?limit=100').set(asAdmin());
    expect(allAfter.body.data.length).toBe(baselineCount + 1);

    const byBrandName = await request(app)
      .get('/api/v1/products/admin?search=boutique%20optics')
      .set(asAdmin());
    expect(byBrandName.body.data.map((p) => p._id)).toEqual([String(frame._id)]);

    const bySku = await request(app).get('/api/v1/products/admin?search=obs-tst').set(asAdmin());
    expect(bySku.body.data.map((p) => p._id)).toEqual([String(frame._id)]);

    const clearContact = await productRepository.create({
      name: 'Aqua Clear Daily Contacts',
      sku: 'CL-CLR-101',
      description: 'Clear daily disposable contact lenses',
      price: 999,
      mrp: 1200,
      category: contactCategory._id,
      brand: rayBrand._id,
      images: ['https://example.com/cl1.jpg'],
      stock: 25,
      isActive: true,
      contactLens: { kind: 'clear', lensesPerBox: 30 },
    });

    const byCategory = await request(app)
      .get('/api/v1/products/admin?search=Contact%20Lenses')
      .set(asAdmin());
    expect(byCategory.body.data.map((p) => p._id)).toContain(String(clearContact._id));
  });

  it('searches users by name, email, and phone, and preserves existing role filter', async () => {
    const allUsers = await request(app).get('/api/v1/admin/users').set(asAdmin());
    expect(allUsers.status).toBe(200);
    expect(allUsers.body.data.length).toBeGreaterThanOrEqual(3);

    const byPhone = await request(app).get('/api/v1/admin/users?search=912345').set(asAdmin());
    expect(byPhone.status).toBe(200);
    expect(byPhone.body.data.map((u) => u._id)).toEqual([String(secondaryUser._id)]);

    const byRole = await request(app).get('/api/v1/admin/users?role=admin').set(asAdmin());
    expect(byRole.body.data).toHaveLength(1);
    expect(byRole.body.data[0].email).toBe('admin@onlinechasmewala.com');
  });

  it('searches returns by return ID, order ID, customer name, and product name, and filters across all 6 statuses', async () => {
    const product = await productRepository.findOne({ isActive: true });
    const orderA = await orderRepository.create({
      orderNumber: 'OC-RET-A1',
      user: demoUser._id,
      items: [{ product: product._id, name: 'Aviator Classic Frame', quantity: 1, price: 1500 }],
      shippingAddress: { fullName: 'Demo Customer', phone: '9876543210', line1: 'MG Rd', city: 'BLR', state: 'KA', pincode: '560001' },
      pricing: { subtotal: 1500, total: 1500 },
      payment: { method: 'cod', status: PAYMENT_STATUS.PAID },
      status: ORDER_STATUS.DELIVERED,
    });
    const orderB = await orderRepository.create({
      orderNumber: 'OC-RET-B2',
      user: secondaryUser._id,
      items: [{ product: product._id, name: 'Wayfarer Pro Frame', quantity: 1, price: 2000 }],
      shippingAddress: { fullName: 'Priya Sharma', phone: '9123456789', line1: 'Park St', city: 'KOL', state: 'WB', pincode: '700016' },
      pricing: { subtotal: 2000, total: 2000 },
      payment: { method: 'upi', status: PAYMENT_STATUS.PAID },
      status: ORDER_STATUS.DELIVERED,
    });

    const statuses = Object.values(RETURN_STATUS);
    expect(statuses).toEqual(['requested', 'approved', 'rejected', 'picked_up', 'refunded', 'completed']);

    for (let index = 0; index < statuses.length; index += 1) {
      const status = statuses[index];
      const usePrimary = index % 2 === 0;
      await returnRepository.create({
        returnNumber: `RET-TEST-0${index + 1}`,
        order: usePrimary ? orderA._id : orderB._id,
        user: usePrimary ? demoUser._id : secondaryUser._id,
        type: 'return',
        items: [
          {
            product: product._id,
            name: usePrimary ? 'Aviator Classic Frame' : 'Wayfarer Pro Frame',
            quantity: 1,
            reason: `Reason ${status}`,
          },
        ],
        status,
      });
    }

    const all = await request(app).get('/api/v1/admin/returns').set(asAdmin());
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(6);

    for (const status of statuses) {
      const res = await request(app).get(`/api/v1/admin/returns?status=${status}`).set(asAdmin());
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].status).toBe(status);
    }

    const byReturnId = await request(app).get('/api/v1/admin/returns?search=RET-TEST-04').set(asAdmin());
    expect(byReturnId.body.data.map((r) => r.status)).toEqual(['picked_up']);

    const byOrderId = await request(app).get('/api/v1/admin/returns?search=OC-RET-B2').set(asAdmin());
    expect(byOrderId.body.data).toHaveLength(3);

    const byCustomer = await request(app).get('/api/v1/admin/returns?search=priya').set(asAdmin());
    expect(byCustomer.body.data).toHaveLength(3);

    const byProductAndStatus = await request(app)
      .get('/api/v1/admin/returns?search=wayfarer&status=completed')
      .set(asAdmin());
    expect(byProductAndStatus.body.data).toHaveLength(1);
    expect(byProductAndStatus.body.data[0].returnNumber).toBe('RET-TEST-06');
  });
});
