import { describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { seedAll } from '../src/utils/seedData.js';
import { Settings } from '../src/models/Settings.js';
import { Category, Product } from '../src/models/index.js';

const app = createApp();
const framePrescription = {
  method:'upload',fileName:'eye.pdf',mimeType:'application/pdf',
  fileData:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 sample').toString('base64')
};

async function login(email, password) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return res.body.data.accessToken;
}

const adminToken = () => login('admin@onlinechasmewala.com', 'Admin@123');
const demoToken = () => login('demo@onlinechasmewala.com', 'Demo@123');

const shippingAddress = {
  fullName: 'Demo Customer',
  phone: '9000000000',
  line1: '12 MG Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560001',
};

describe('Lens package product-type assignments & compatibility', () => {
  beforeEach(async () => {
    await seedAll();
  });

  it('skips malformed, unrestricted and full lists without rewriting other settings', async () => {
    const token = await adminToken();
    const settings = await Settings.getSingleton();
    const packageId = 'anti-glare';
    const productTypes = ['eyeglasses', 'contact-lenses'];
    const path = 'frameLensConfiguration.prescriptionFields.0.ranges';
    const range = { powerType: 'single-vision', packageId, min: -20, max: 20, price: 50, isActive: true };
    await Settings.collection.updateOne({ _id: settings._id }, { $set: { [path]: [range] } });
    const expected = (await Settings.findById(settings._id).lean()).frameLensConfiguration;
    expected.packages.find((p) => p.id === packageId).enabledProductTypes = productTypes;
    const full = Array.from({ length: 24 }, (_, i) => 'other-' + i);
    const protectedIds = [];
    const customIds = [];
    for (const slug of productTypes) {
      const category = await Category.findOne({ slug });
      const base = { category: category._id };
      if (slug === 'contact-lenses') base.contactLens = { kind: 'clear' };
      for (const value of [undefined, null, 'old', { 0: 'old' }, [], full, [packageId]]) {
        const doc = value === undefined ? base : { ...base, availableLensPackages: value };
        const sku = 'protected-' + protectedIds.length;
        const result = await Product.collection.insertOne({ ...doc, sku, slug: sku });
        protectedIds.push(result.insertedId);
      }
      const sku = 'custom-' + slug;
      const custom = await Product.collection.insertOne({
        ...base, sku, slug: sku, availableLensPackages: full.slice(1),
      });
      customIds.push(custom.insertedId);
    }
    const protectedDocs = () =>
      Product.collection.find({ _id: { $in: protectedIds } }).sort({ _id: 1 }).toArray();
    const before = await protectedDocs();
    const apply = (body) => request(app).post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${token}`).send(body).expect(200);
    await apply({ packageId, productTypes });
    for (const _id of customIds)
      expect((await Product.collection.findOne({ _id })).availableLensPackages)
        .toEqual([...full.slice(1), packageId]);
    expect((await apply({ packageId, productTypes })).body.data.updatedCount).toBe(0);
    await apply({ packageId });
    expect(await protectedDocs()).toEqual(before);
    expect((await Settings.findById(settings._id).lean()).frameLensConfiguration).toEqual(expected);
  });

  it('rejects non-admin users', async () => {
    const res = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .send({ packageId: 'anti-glare', productTypes: ['eyeglasses'] });
    expect(res.status).toBe(401);

    const customerToken = await demoToken();
    const forbidden = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ packageId: 'anti-glare', productTypes: ['eyeglasses'] });
    expect(forbidden.status).toBe(403);
  });

  it('preserves legacy frame-only sync when productTypes is omitted', async () => {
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

  it('persists individual, multiple, and deselected product types without duplicates', async () => {
    const token = await adminToken();

    // Select multiple types (including duplicate to test deduplication)
    const enableMulti = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${token}`)
      .send({
        packageId: 'photochromic',
        productTypes: ['eyeglasses', 'sunglasses', 'sunglasses'],
      });
    expect(enableMulti.status).toBe(200);
    expect(enableMulti.body.data.enabledProductTypes).toEqual(['eyeglasses', 'sunglasses']);

    // Verify persistence via storefront & admin settings endpoints
    const storefrontSettings = await request(app).get('/api/v1/settings/frame-lenses');
    const persistedPack = storefrontSettings.body.data.packages.find((p) => p.id === 'photochromic');
    expect(persistedPack.enabledProductTypes).toEqual(['eyeglasses', 'sunglasses']);

    // Deselect eyeglasses while preserving sunglasses
    const deselectEye = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${token}`)
      .send({ packageId: 'photochromic', productTypes: ['sunglasses'] });
    expect(deselectEye.status).toBe(200);
    expect(deselectEye.body.data.enabledProductTypes).toEqual(['sunglasses']);

    const adminSettings = await request(app)
      .get('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${token}`);
    const afterDeselect = adminSettings.body.data.frameLensConfiguration.packages.find(
      (p) => p.id === 'photochromic'
    );
    expect(afterDeselect.enabledProductTypes).toEqual(['sunglasses']);

    // Other packages keep their own independent product-type configurations
    const antiGlare = adminSettings.body.data.frameLensConfiguration.packages.find(
      (p) => p.id === 'anti-glare'
    );
    expect(antiGlare.enabledProductTypes).toEqual(['eyeglasses']);
  });

  it('does not enable frame packages on contact lenses by default and rejects incompatible API requests', async () => {
    const [aToken, cToken, cats, brands] = await Promise.all([
      adminToken(),
      demoToken(),
      request(app).get('/api/v1/categories'),
      request(app).get('/api/v1/brands'),
    ]);
    const eyeCat = cats.body.data.find((c) => c.slug === 'eyeglasses');
    const sunCat = cats.body.data.find((c) => c.slug === 'sunglasses');
    const clCat = cats.body.data.find((c) => c.slug === 'contact-lenses');
    const accCat = cats.body.data.find((c) => c.slug === 'accessories');
    const brandId = brands.body.data[0]._id;

    // Create fresh products of each type
    const [newEye, newSun, newClearCL, newSolutionCL, newAccessory] = await Promise.all([
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${aToken}`)
        .send({
          name: 'Inherited Eyeglasses Frame',
          sku: 'INHERIT-EYE-1',
          description: 'New eyeglasses product inheriting category-wide lens packages.',
          price: 1500,
          mrp: 2000,
          stock: 10,
          category: eyeCat._id,
          brand: brandId,
          images: ['https://example.com/eye.jpg'],
        }),
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${aToken}`)
        .send({
          name: 'Inherited Sunglasses Frame',
          sku: 'INHERIT-SUN-1',
          description: 'New sunglasses product inheriting category-wide lens packages.',
          price: 1800,
          mrp: 2500,
          stock: 10,
          category: sunCat._id,
          brand: brandId,
          images: ['https://example.com/sun.jpg'],
        }),
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${aToken}`)
        .send({
          name: 'Clear Monthly Contacts',
          sku: 'INHERIT-CL-CLEAR-1',
          description: 'Compatible clear contact lens product.',
          price: 899,
          mrp: 1299,
          stock: 10,
          category: clCat._id,
          brand: brandId,
          images: ['https://example.com/cl.jpg'],
          contactLens: {
            kind: 'clear',
            powerModes: ['with-power', 'zero-power'],
            packOptions: [{ label: '6 lenses/box', units: 6, price: 899, mrp: 1299 }],
          },
        }),
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${aToken}`)
        .send({
          name: 'Contact Lens Solution 120ml',
          sku: 'INHERIT-CL-SOL-1',
          description: 'Incompatible solution product in contact-lenses category.',
          price: 299,
          mrp: 399,
          stock: 10,
          category: clCat._id,
          brand: brandId,
          images: ['https://example.com/sol.jpg'],
          contactLens: {
            kind: 'solution',
            powerModes: ['zero-power'],
            packOptions: [{ label: '120 ml', units: 1, price: 299, mrp: 399 }],
          },
        }),
      request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${aToken}`)
        .send({
          name: 'Hard Frame Case',
          sku: 'INHERIT-ACC-1',
          description: 'Ineligible accessory product.',
          price: 199,
          mrp: 399,
          stock: 10,
          category: accCat._id,
          brand: brandId,
          images: ['https://example.com/acc.jpg'],
        }),
    ]);

    // By default, anti-glare is enabled ONLY for eyeglasses (not sunglasses, not contact-lenses)
    const eyeOk = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newEye.body.data._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:anti-glare', baseType: 'single-vision', packageId: 'anti-glare' },
      });
    expect(eyeOk.status).toBe(200);

    const sunBlocked = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newSun.body.data._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:anti-glare', baseType: 'single-vision', packageId: 'anti-glare' },
      });
    expect(sunBlocked.status).toBe(422);

    const clBlocked = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newClearCL.body.data._id,
        quantity: 1,
        lensOption: { type: 'contact-clear-with-power-0-0:anti-glare', baseType: 'with-power', packageId: 'anti-glare' },
      });
    expect(clBlocked.status).toBe(422);

    const accBlocked = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newAccessory.body.data._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:anti-glare', baseType: 'single-vision', packageId: 'anti-glare' },
      });
    expect(accBlocked.status).toBe(422);

    // Enable blu-screen for sunglasses and contact-lenses ONLY (not eyeglasses)
    const enableSunCl = await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${aToken}`)
      .send({ packageId: 'blu-screen', productTypes: ['sunglasses', 'contact-lenses'] });
    expect(enableSunCl.status).toBe(200);

    // Sunglasses now accepts blu-screen with server-derived pricing
    const sunOk = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newSun.body.data._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:blu-screen', baseType: 'single-vision', packageId: 'blu-screen', price: 0 },
      });
    expect(sunOk.status).toBe(200);
    expect(sunOk.body.data.items.find((i) => i.product._id === newSun.body.data._id).lensOption.price).toBe(500);

    // Compatible clear contact lens now accepts blu-screen
    const clOk = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newClearCL.body.data._id,
        quantity: 1,
        lensOption: { type: 'contact-clear-with-power-0-0:blu-screen', baseType: 'with-power', packageId: 'blu-screen', price: 0 },
      });
    expect(clOk.status).toBe(200);
    expect(clOk.body.data.items.find((i) => i.product._id === newClearCL.body.data._id).lensOption.price).toBe(500);

    // Solution in contact-lenses category STILL rejects blu-screen even though contact-lenses is enabled
    const solBlocked = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newSolutionCL.body.data._id,
        quantity: 1,
        lensOption: { type: 'contact-solution-zero-power-0-0:blu-screen', baseType: 'zero-power', packageId: 'blu-screen' },
      });
    expect(solBlocked.status).toBe(422);

    // Eyeglasses rejects blu-screen because eyeglasses is no longer in blu-screen's enabledProductTypes
    const eyeBlockedAfterDeselect = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newEye.body.data._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:blu-screen', baseType: 'single-vision', packageId: 'blu-screen' },
      });
    expect(eyeBlockedAfterDeselect.status).toBe(422);

    // Individual product override allows blu-screen on one specific eyeglass frame
    await request(app)
      .patch(`/api/v1/products/${newEye.body.data._id}`)
      .set('Authorization', `Bearer ${aToken}`)
      .send({ availableLensPackages: ['blu-screen'] });

    const eyeOverrideOk = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: newEye.body.data._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:blu-screen', baseType: 'single-vision', packageId: 'blu-screen' },
      });
    expect(eyeOverrideOk.status).toBe(200);

    // Deselecting sunglasses blocks checkout if stale item remains in cart
    await request(app)
      .post('/api/v1/products/admin/enable-lens-package')
      .set('Authorization', `Bearer ${aToken}`)
      .send({ packageId: 'blu-screen', productTypes: ['contact-lenses'] });

    const staleOrder = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${cToken}`)
      .send({ shippingAddress, paymentMethod: 'cod' });
    expect(staleOrder.status).toBe(422);
  });

  it('treats legacy Settings packages without enabledProductTypes as eyeglasses-only (not contact lenses)', async () => {
    const [cToken, cats, brands] = await Promise.all([
      demoToken(),
      request(app).get('/api/v1/categories'),
      request(app).get('/api/v1/brands'),
    ]);
    const aToken = await adminToken();
    const clCat = cats.body.data.find((c) => c.slug === 'contact-lenses');
    const brandId = brands.body.data[0]._id;

    const clRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${aToken}`)
      .send({
        name: 'Legacy Migration Contact Lens',
        sku: 'LEGACY-CL-1',
        description: 'Contact lens used to verify migration safety.',
        price: 799,
        mrp: 999,
        stock: 10,
        category: clCat._id,
        brand: brandId,
        images: ['https://example.com/cl.jpg'],
        contactLens: { kind: 'clear', powerModes: ['with-power'] },
      });

    // Simulate pre-migration DB document lacking enabledProductTypes
    await Settings.updateOne(
      { key: 'global' },
      { $unset: { 'frameLensConfiguration.packages.$[].enabledProductTypes': '' } }
    );

    const eyeProduct = (await request(app).get('/api/v1/products?category=eyeglasses&inStock=true&limit=1')).body.data[0];

    const eyeAllowed = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: eyeProduct._id,
        quantity: 1,
        prescription: framePrescription,
        lensOption: { type: 'single-vision:anti-glare', baseType: 'single-vision', packageId: 'anti-glare' },
      });
    expect(eyeAllowed.status).toBe(200);

    const clBlocked = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${cToken}`)
      .send({
        productId: clRes.body.data._id,
        quantity: 1,
        lensOption: { type: 'contact-clear-with-power-0-0:anti-glare', baseType: 'with-power', packageId: 'anti-glare' },
      });
    expect(clBlocked.status).toBe(422);
  });
});
