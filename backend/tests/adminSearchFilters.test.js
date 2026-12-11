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

describe('Admin Search and Filter APIs', () => {
  let adminToken;
  let userToken;
  let demoUser;
  let secondaryUser;
  let rayBrand;
  let inactiveBrand;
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
    inactiveBrand = await brandRepository.create({
      name: 'Dormant Optics',
      isActive: false,
      order: 99,
    });
  });

  const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });
  const asUser = () => ({ Authorization: `Bearer ${userToken}` });

  it('searches and filters admin orders by order ID, customer name, email, phone, statuses, date range, and pagination', async () => {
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
      createdAt: new Date('2026-10-05T10:00:00.000Z'),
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
      createdAt: new Date('2026-10-15T18:30:00.000Z'),
    });

    const order3 = await orderRepository.create({
      orderNumber: 'OC-GAMMA-300003',
      user: demoUser._id,
      items: [{ product: product._id, name: product.name, quantity: 1, price: product.price }],
      shippingAddress: {
        fullName: 'Rohan Verma',
        phone: '9000011111',
        line1: '5 Link Rd',
        city: 'Mumbai',
        state: 'MH',
        pincode: '400050',
      },
      pricing: { subtotal: product.price, total: product.price },
      payment: { method: 'card', status: PAYMENT_STATUS.FAILED },
      status: ORDER_STATUS.CANCELLED,
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
    });

    // Search by Order ID (partial, case-insensitive)
    const byOrderNumber = await request(app).get('/api/v1/admin/orders?search=alpha-100').set(asAdmin());
    expect(byOrderNumber.status).toBe(200);
    expect(byOrderNumber.body.data.map((o) => o._id)).toEqual([String(order1._id)]);

    // Search by shipping customer name
    const byShippingName = await request(app).get('/api/v1/admin/orders?search=aarav').set(asAdmin());
    expect(byShippingName.body.data.map((o) => o._id)).toEqual([String(order1._id)]);

    // Search by account email
    const byEmail = await request(app).get('/api/v1/admin/orders?search=PRIYA.SHARMA@example').set(asAdmin());
    expect(byEmail.body.data.map((o) => o._id)).toEqual([String(order2._id)]);

    // Search by phone including regex special character '+'
    const byPhone = await request(app)
      .get(`/api/v1/admin/orders?search=${encodeURIComponent('+91-887766')}`)
      .set(asAdmin());
    expect(byPhone.body.data.map((o) => o._id)).toEqual([String(order2._id)]);

    // Filter by order status & payment status
    const byPayment = await request(app)
      .get('/api/v1/admin/orders?status=cancelled&paymentStatus=failed')
      .set(asAdmin());
    expect(byPayment.body.data.map((o) => o._id)).toEqual([String(order3._id)]);

    // Filter by date range inclusive of end day
    const byDateRange = await request(app)
      .get('/api/v1/admin/orders?from=2026-10-15&to=2026-10-15')
      .set(asAdmin());
    expect(byDateRange.body.data.map((o) => o._id)).toEqual([String(order2._id)]);

    // Pagination check
    const page1 = await request(app).get('/api/v1/admin/orders?page=1&limit=2').set(asAdmin());
    const page2 = await request(app).get('/api/v1/admin/orders?page=2&limit=2').set(asAdmin());
    expect(page1.body.data).toHaveLength(2);
    expect(page2.body.data).toHaveLength(1);
    expect(page1.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });

    // Validation rejects invalid status or malformed date
    const badStatus = await request(app).get('/api/v1/admin/orders?status=invalid_status').set(asAdmin());
    expect(badStatus.status).toBe(422);
    const badDate = await request(app).get('/api/v1/admin/orders?from=not-a-date').set(asAdmin());
    expect(badDate.status).toBe(422);
  });

  it('searches and filters admin products and contact lenses across name, SKU, brand, category, stock, and published status', async () => {
    const outOfStockFrame = await productRepository.create({
      name: 'Obsidian Zero Stock Frame',
      sku: 'OBS-ZERO-001',
      description: 'Out of stock test frame description',
      price: 1999,
      mrp: 2499,
      category: eyeglassesCategory._id,
      brand: inactiveBrand._id,
      images: ['https://example.com/frame.jpg'],
      stock: 0,
      lowStockThreshold: 5,
      isActive: false,
    });

    const lowStockFrame = await productRepository.create({
      name: 'Amber Low Stock Frame',
      sku: 'AMB-LOW-002',
      description: 'Low stock test frame description',
      price: 2299,
      mrp: 2999,
      category: eyeglassesCategory._id,
      brand: rayBrand._id,
      images: ['https://example.com/frame2.jpg'],
      stock: 3,
      lowStockThreshold: 5,
      isActive: true,
    });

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
      lowStockThreshold: 5,
      isActive: true,
      contactLens: { kind: 'clear', lensesPerBox: 30 },
    });

    const colorContact = await productRepository.create({
      name: 'Hazel Tint Colour Contacts',
      sku: 'CL-COL-102',
      description: 'Monthly colour contact lenses',
      price: 799,
      mrp: 999,
      category: contactCategory._id,
      brand: inactiveBrand._id,
      images: ['https://example.com/cl2.jpg'],
      stock: 0,
      lowStockThreshold: 5,
      isActive: false,
      contactLens: { kind: 'color', lensesPerBox: 2 },
    });

    // Search by brand name
    const byBrandName = await request(app)
      .get('/api/v1/products/admin?search=dormant%20optics')
      .set(asAdmin());
    expect(byBrandName.status).toBe(200);
    expect(byBrandName.body.data.map((p) => p._id)).toEqual(
      expect.arrayContaining([String(outOfStockFrame._id), String(colorContact._id)])
    );

    // Search by category name + SKU
    const byCategoryName = await request(app)
      .get('/api/v1/products/admin?search=Contact%20Lenses')
      .set(asAdmin());
    expect(byCategoryName.body.data.map((p) => p._id)).toEqual(
      expect.arrayContaining([String(clearContact._id), String(colorContact._id)])
    );

    const bySku = await request(app)
      .get('/api/v1/products/admin?search=obs-zero')
      .set(asAdmin());
    expect(bySku.body.data.map((p) => p._id)).toEqual([String(outOfStockFrame._id)]);

    // Filter by stockStatus and isActive
    const outOfStock = await request(app)
      .get('/api/v1/products/admin?stockStatus=out_of_stock&isActive=false')
      .set(asAdmin());
    expect(outOfStock.body.data.map((p) => p._id)).toEqual(
      expect.arrayContaining([String(outOfStockFrame._id), String(colorContact._id)])
    );

    const lowStock = await request(app)
      .get(`/api/v1/products/admin?stockStatus=low_stock&brand=${rayBrand._id}`)
      .set(asAdmin());
    expect(lowStock.body.data.some((p) => p._id === String(lowStockFrame._id))).toBe(true);
    expect(lowStock.body.data.every((p) => p.stock > 0 && p.stock <= p.lowStockThreshold)).toBe(true);

    // Contact lenses scoped by category slug + contactLensKind + brand + published
    const contactFiltered = await request(app)
      .get(`/api/v1/products/admin?category=contact-lenses&contactLensKind=color&brand=${inactiveBrand._id}&isActive=false`)
      .set(asAdmin());
    expect(contactFiltered.status).toBe(200);
    expect(contactFiltered.body.data.map((p) => p._id)).toEqual([String(colorContact._id)]);

    const contactClear = await request(app)
      .get('/api/v1/products/admin?category=contact-lenses&contactLensKind=clear&stockStatus=in_stock')
      .set(asAdmin());
    expect(contactClear.body.data.map((p) => p._id)).toContain(String(clearContact._id));

    // Invalid query rejected
    const invalidStock = await request(app)
      .get('/api/v1/products/admin?stockStatus=weird')
      .set(asAdmin());
    expect(invalidStock.status).toBe(422);
  });

  it('lists, searches, filters, and paginates admin brands including inactive brands', async () => {
    const blocked = await request(app).get('/api/v1/admin/brands').set(asUser());
    expect(blocked.status).toBe(403);

    const allBrands = await request(app).get('/api/v1/admin/brands').set(asAdmin());
    expect(allBrands.status).toBe(200);
    expect(allBrands.body.data.some((b) => b._id === String(inactiveBrand._id))).toBe(true);

    const inactiveOnly = await request(app)
      .get('/api/v1/admin/brands?isActive=false&search=dormant')
      .set(asAdmin());
    expect(inactiveOnly.status).toBe(200);
    expect(inactiveOnly.body.data.map((b) => b._id)).toEqual([String(inactiveBrand._id)]);

    const emptyBrands = await request(app)
      .get('/api/v1/admin/brands?isActive=true&search=dormant')
      .set(asAdmin());
    expect(emptyBrands.body.data).toEqual([]);
  });

  it('searches users by name, email, and phone, and filters by role and active status', async () => {
    const byPhone = await request(app).get('/api/v1/admin/users?search=912345').set(asAdmin());
    expect(byPhone.status).toBe(200);
    expect(byPhone.body.data.map((u) => u._id)).toEqual([String(secondaryUser._id)]);

    const disabledUsers = await request(app)
      .get('/api/v1/admin/users?role=user&isActive=false')
      .set(asAdmin());
    expect(disabledUsers.body.data.map((u) => u._id)).toEqual([String(secondaryUser._id)]);

    const activeAdmins = await request(app)
      .get('/api/v1/admin/users?role=admin&isActive=true')
      .set(asAdmin());
    expect(activeAdmins.body.data).toHaveLength(1);
    expect(activeAdmins.body.data[0].email).toBe('admin@onlinechasmewala.com');
  });

  it('searches returns by return ID, order ID, customer name, and product name, and filters across all 6 statuses and date range', async () => {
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

    const createdReturns = [];
    for (let index = 0; index < statuses.length; index += 1) {
      const status = statuses[index];
      const usePrimary = index % 2 === 0;
      const doc = await returnRepository.create({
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
        createdAt: new Date(`2026-11-0${index + 1}T10:00:00.000Z`),
      });
      createdReturns.push(doc);
    }

    // All Statuses (no status param) returns all 6
    const all = await request(app).get('/api/v1/admin/returns').set(asAdmin());
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(6);

    // Each of the 6 return statuses filters accurately
    for (const status of statuses) {
      const res = await request(app).get(`/api/v1/admin/returns?status=${status}`).set(asAdmin());
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].status).toBe(status);
    }

    // Search by return ID
    const byReturnId = await request(app).get('/api/v1/admin/returns?search=RET-TEST-04').set(asAdmin());
    expect(byReturnId.body.data.map((r) => r.status)).toEqual(['picked_up']);

    // Search by order ID
    const byOrderId = await request(app).get('/api/v1/admin/returns?search=OC-RET-B2').set(asAdmin());
    expect(byOrderId.body.data).toHaveLength(3);

    // Search by customer name
    const byCustomer = await request(app).get('/api/v1/admin/returns?search=priya').set(asAdmin());
    expect(byCustomer.body.data).toHaveLength(3);

    // Search by product name + status + date range
    const combined = await request(app)
      .get('/api/v1/admin/returns?search=aviator&status=completed&from=2026-11-01&to=2026-11-06')
      .set(asAdmin());
    expect(combined.body.data).toHaveLength(0); // completed was index 5 (odd -> orderB / Wayfarer)

    const combinedMatch = await request(app)
      .get('/api/v1/admin/returns?search=wayfarer&status=completed&from=2026-11-06&to=2026-11-06')
      .set(asAdmin());
    expect(combinedMatch.body.data).toHaveLength(1);
    expect(combinedMatch.body.data[0].returnNumber).toBe('RET-TEST-06');

    // Pagination
    const page1 = await request(app).get('/api/v1/admin/returns?page=1&limit=4').set(asAdmin());
    const page2 = await request(app).get('/api/v1/admin/returns?page=2&limit=4').set(asAdmin());
    expect(page1.body.data).toHaveLength(4);
    expect(page2.body.data).toHaveLength(2);
    expect(page1.body.meta).toMatchObject({ page: 1, total: 6, totalPages: 2 });
  });
});
