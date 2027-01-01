import { Settings } from '../src/models/Settings.js';
import { DEFAULT_FRAME_LENS_CONFIGURATION } from '../src/constants/frameLenses.js';
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { seedAll } from '../src/utils/seedData.js';
import { Product } from '../src/models/Product.js';

const app = createApp();

async function demoToken() {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'demo@onlinechasmewala.com', password: 'Demo@123' });
  return res.body.data.accessToken;
}

async function firstInStockProduct() {
  const res = await request(app).get('/api/v1/products?inStock=true&limit=1');
  return res.body.data[0];
}

async function firstFrameProduct() {
  const res = await request(app).get('/api/v1/products?category=eyeglasses&inStock=true&limit=1');
  return res.body.data[0];
}

const address = {
  fullName: 'Demo Customer',
  phone: '9000000000',
  line1: '12 MG Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560001',
};

describe('Cart & checkout flow', () => {
  let token;
  let product;

  beforeEach(async () => {
    await seedAll();
    token = await demoToken();
    product = await firstInStockProduct();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('retains lens package metadata and uploaded prescriptions through cart and order', async () => {
    const frame = await firstFrameProduct();
    const lensOption = { type: 'single-vision:anti-glare', baseType: 'single-vision', packageId: 'anti-glare', label: 'With Power · Anti-Glare', subtitle: 'Custom coating', price: 5000 };
    const prescription = { method: 'upload', fileName: 'eye.pdf', mimeType: 'application/pdf', fileData: `data:application/pdf;base64,${Buffer.from('%PDF-1.4\nsample').toString('base64')}` };
    const cart = await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: frame._id, quantity: 1, lensOption, prescription });
    expect(cart.status).toBe(200);
    expect(cart.body.data.items[0].lensOption.packageId).toBe('anti-glare');
    const order = await request(app).post('/api/v1/orders').set(auth()).send({ shippingAddress: address, paymentMethod: 'cod' });
    expect(order.status).toBe(201);
    expect(order.body.data.items[0].prescription.fileData).toBe(prescription.fileData);
    expect(order.body.data.items[0].lensOption.baseType).toBe('single-vision');
    expect(order.body.data.items[0].lensOption.price).toBe(0);
  });

  it('derives lens prices from server configuration instead of client values', async () => {
    const frame = await firstFrameProduct();
    const cart = await request(app)
      .post('/api/v1/cart/items')
      .set(auth())
      .send({
        productId: frame._id,
        quantity: 1,
        lensOption: {
          type: 'single-vision:blu-thin',
          baseType: 'single-vision',
          packageId: 'blu-thin',
          label: 'Free lenses',
          price: 0,
        },
        prescription:{method:'upload',fileName:'eye.pdf',mimeType:'application/pdf',fileData:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4 sample').toString('base64')},
      });

    expect(cart.status).toBe(200);
    expect(cart.body.data.items[0].lensOption.price).toBe(1200);
    expect(cart.body.data.items[0].lensOption.label).not.toBe('Free lenses');
  });

  it('quotes frame-only, zero power and uploads with the selected package price only',async()=>{
    const frame=await firstFrameProduct();
    const preview=body=>request(app).post('/api/v1/products/'+frame._id+'/lens-quote').send(body);
    const bare=await preview({baseType:'frame-only'}).expect(200);
    expect(bare.body.data).toMatchObject({unitPrice:frame.price,powerPrice:0});
    const zero=await preview({baseType:'zero-power',packageId:'anti-glare'}).expect(200);
    expect(zero.body.data.powerPrice).toBe(0);
    const upload={baseType:'single-vision',prescription:{method:'upload'}};
    const basic=await preview({...upload,packageId:'anti-glare'}).expect(200);
    const premium=await preview({...upload,packageId:'blu-thin'}).expect(200);
    expect(premium.body.data.unitPrice-basic.body.data.unitPrice).toBe(1200);
    await preview({...upload,packageId:'anti-glare',price:1}).expect(422);
  });

  it('uses identical live quotes through quantity changes, reconfirmation and immutable snapshots',async()=>{
    const frame=await firstFrameProduct();
    const config=structuredClone(DEFAULT_FRAME_LENS_CONFIGURATION);
    const [sph,cyl,,add]=config.prescriptionFields;
    const band=(min,max,price)=>({powerType:'progressive',min,max,price,isActive:true});
    sph.ranges=[band(-20,0,100),band(0.25,20,250)];
    cyl.ranges=[band(-10,0,20)];
    add.ranges=[band(0.75,3.5,15)];
    const pack=config.packages.find(p=>p.id==='anti-glare');
    pack.powerTypes=['progressive'];
    const update=()=>Settings.findOneAndUpdate({key:'global'},{frameLensConfiguration:config},{upsert:true});
    await update();
    const post=(path,body)=>request(app).post('/api/v1/'+path).set(auth()).send(body);
    const values={'rightEye:sph':'-20','leftEye:sph':'20','leftEye:cyl':'-1','leftEye:axis':'60','rightEye:add':'1'};
    const prescription={method:'manual',values};
    const input={baseType:'progressive',packageId:pack.id};
    const line={productId:frame._id,quantity:1,lensOption:{...input,type:'progressive:'+pack.id,price:1,powerPrice:0},prescription};
    const preview=await post('products/'+frame._id+'/lens-quote',{...input,prescription}).expect(200);
    expect(preview.body.data.powerPrice).toBe(285);
    const cart=await post('cart/items',line).expect(200);
    const item=cart.body.data.items[0];
    expect(item.unitPrice).toBe(preview.body.data.unitPrice);
    expect(item.lensOption.charges).toHaveLength(3);
    const changed=await request(app).patch('/api/v1/cart/items/'+item._id).set(auth()).send({quantity:2}).expect(200);
    expect(changed.body.data.summary.subtotal).toBe(item.unitPrice*2);
    const other={...line,prescription:{method:'manual',values:{'rightEye:sph':'0','leftEye:sph':'0'}}};
    const merged=await post('cart/merge',{items:[line,other]}).expect(200);
    expect(merged.body.data.items.map(i=>i.lensOption.powerPrice)).toEqual([285,100]);
    await post('cart/merge',{items:[{...line,prescription:{method:'manual',values:{...values,'rightEye:sph':'21'}}}]}).expect(422);
    await post('cart/items',{...line,prescription:undefined}).expect(422);
    await post('cart/items',{...line,prescription:{method:'later'}}).expect(422);
    await post('cart/merge',{items:[{...line,prescription:{method:'later'}}]}).expect(422);
    await post('cart/items',{...line,prescription:{...prescription,rightEye:{sph:'0'}}}).expect(422);
    await post('cart/items',{...line,prescription:{method:'upload',fileName:'fake.pdf'}}).expect(422);
    const old=(await post('orders/quote',{}).expect(200)).body.data;
    const order={shippingAddress:address,paymentMethod:'cod',quoteId:old.quoteId};
    sph.ranges[0].price=120;
    await update();
    await post('orders/create-payment-intent',{quoteId:old.quoteId}).expect(409);
    await post('orders',order).expect(409);
    const fresh=(await post('orders/quote',{}).expect(200)).body.data;
    expect(fresh.pricing.subtotal).toBe(old.pricing.subtotal+20);
    const intent=(await post('orders/create-payment-intent',{quoteId:fresh.quoteId}).expect(200)).body.data;
    expect(intent.amount).toBe(fresh.pricing.total);
    const placed=(await post('orders',{...order,quoteId:fresh.quoteId}).expect(201)).body.data;
    expect(placed.pricing.total).toBe(fresh.pricing.total);
    sph.ranges[0].price=900;
    await update();
    const read=await request(app).get('/api/v1/orders/'+placed.orderNumber).set(auth()).expect(200);
    expect(read.body.data.items[0].lensOption.powerPrice).toBe(285);
    expect(read.body.data.items[0].prescription.values).toEqual(values);
    expect(read.body.data.pricing.total).toBe(fresh.pricing.total);
    pack.isActive=false;
    await update();
    await post('cart/items',line).expect(422);
  });

  it('rejects prescription payloads with mismatched file content', async () => {
    const response = await request(app)
      .post('/api/v1/cart/items')
      .set(auth())
      .send({
        productId: product._id,
        quantity: 1,
        prescription: {
          method: 'upload',
          fileName: 'fake.pdf',
          mimeType: 'application/pdf',
          fileData: 'data:application/pdf;base64,aGVsbG8=',
        },
      });
    expect(response.status).toBe(422);
  });

  it('requires auth for the cart', async () => {
    const res = await request(app).get('/api/v1/cart');
    expect(res.status).toBe(401);
  });

  it('adds items and computes a subtotal from live prices', async () => {
    const res = await request(app)
      .post('/api/v1/cart/items')
      .set(auth())
      .send({ productId: product._id, quantity: 2 });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.summary.subtotal).toBe(product.price * 2);
    expect(res.body.data.summary.itemCount).toBe(2);
  });

  it('updates and removes cart items', async () => {
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: product._id, quantity: 1 });
    let cart = (await request(app).get('/api/v1/cart').set(auth())).body.data;
    const itemId = cart.items[0]._id;

    const updated = await request(app).patch(`/api/v1/cart/items/${itemId}`).set(auth()).send({ quantity: 3 });
    expect(updated.body.data.items[0].quantity).toBe(3);

    const removed = await request(app).delete(`/api/v1/cart/items/${itemId}`).set(auth());
    expect(removed.body.data.items).toHaveLength(0);
  });

  it('validates a coupon against the subtotal', async () => {
    // Choose a qualifying item explicitly; catalogue ordering can return a cheap accessory.
    const eligible = await request(app).get('/api/v1/products?inStock=true&minPrice=999&limit=1');
    expect(eligible.body.data).toHaveLength(1);
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: eligible.body.data[0]._id, quantity: 1 });
    const cart = (await request(app).get('/api/v1/cart').set(auth())).body.data;
    expect(cart.summary.subtotal).toBeGreaterThanOrEqual(999);

    const ok = await request(app)
      .post('/api/v1/coupons/validate')
      .set(auth())
      .send({ code: 'WELCOME10', subtotal: cart.summary.subtotal });
    expect(ok.status).toBe(200);
    expect(ok.body.data.discount).toBeGreaterThan(0);

    const bad = await request(app)
      .post('/api/v1/coupons/validate')
      .set(auth())
      .send({ code: 'NOPE', subtotal: cart.summary.subtotal });
    expect(bad.status).toBe(400);
  });

  it('quotes an order with shipping and discount', async () => {
    const eligible = await request(app).get('/api/v1/products?inStock=true&minPrice=999&limit=1');
    expect(eligible.body.data).toHaveLength(1);
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: eligible.body.data[0]._id, quantity: 2 });
    const quote = await request(app)
      .post('/api/v1/orders/quote')
      .set(auth())
      .send({ couponCode: 'WELCOME10', deliveryMethod: 'standard' });
    expect(quote.status).toBe(200);
    expect(quote.body.data.pricing.total).toBeGreaterThan(0);
    expect(quote.body.data.pricing.discount).toBeGreaterThan(0);
  });

  it('places an order (mock payment), decrements stock and clears the cart', async () => {
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: product._id, quantity: 2 });

    const order = await request(app)
      .post('/api/v1/orders')
      .set(auth())
      .send({ shippingAddress: address, paymentMethod: 'card', paymentToken: 'tok_ok', deliveryMethod: 'standard' });
    expect(order.status).toBe(201);
    expect(order.body.data.orderNumber).toMatch(/^OC-/);
    expect(order.body.data.status).toBe('confirmed');
    expect(order.body.data.payment.status).toBe('paid');

    // Cart is cleared.
    const cart = await request(app).get('/api/v1/cart').set(auth());
    expect(cart.body.data.items).toHaveLength(0);

    // Stock decremented.
    const after = await request(app).get(`/api/v1/products/${product.slug}`);
    expect(after.body.data.stock).toBe(product.stock - 2);

    // Appears in my orders.
    const mine = await request(app).get('/api/v1/orders').set(auth());
    expect(mine.body.data.length).toBe(1);
  });

  it('does not oversell when two users check out the last unit concurrently', async () => {
    const secondUser = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Second User', email: 'second@example.com', password: 'Secret@123' });
    const secondToken = secondUser.body.data.accessToken;
    await Product.updateOne({ _id: product._id }, { $set: { stock: 1 } });
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: product._id, quantity: 1 });
    await request(app)
      .post('/api/v1/cart/items')
      .set({ Authorization: `Bearer ${secondToken}` })
      .send({ productId: product._id, quantity: 1 });

    const place = (token) =>
      request(app)
        .post('/api/v1/orders')
        .set({ Authorization: `Bearer ${token}` })
        .send({ shippingAddress: address, paymentMethod: 'card', paymentToken: 'tok_ok' });
    const responses = await Promise.all([place(token), place(secondToken)]);
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(responses.every((response) => [201, 409].includes(response.status))).toBe(true);
    expect(await Product.findById(product._id)).toMatchObject({
      stock: 0, soldCount: product.soldCount + 1,
    });
  });

  it('releases earlier products if the last product sells out after the quote', async () => {
    const products = await Product.find({ isActive: true, stock: { $gt: 0 } }).sort({ _id: 1 }).limit(2);
    for (const item of products) {
      await request(app).post('/api/v1/cart/items').set(auth())
        .send({ productId: item.id, quantity: 1 }).expect(200);
    }
    const [first, last] = products;
    const original = Product.updateOne.bind(Product);
    const spy = jest.spyOn(Product, 'updateOne').mockImplementation(async (filter, update) => {
      if (String(filter._id) === last.id && filter.stock)
        await original({ _id: last.id }, { $set: { stock: 0 } });
      return original(filter, update);
    });
    try {
      await request(app).post('/api/v1/orders').set(auth())
        .send({ shippingAddress: address, paymentMethod: 'cod' }).expect(409);
      expect(spy).toHaveBeenCalledTimes(3);
    } finally {
      spy.mockRestore();
    }
    expect(await Product.findById(first.id)).toMatchObject({ stock: first.stock, soldCount: first.soldCount });
    expect((await Product.findById(last.id)).stock).toBe(0);
    expect((await request(app).get('/api/v1/orders').set(auth())).body.data).toHaveLength(0);
  });

  it('fails the order when payment is declined (tok_fail)', async () => {
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: product._id, quantity: 1 });
    const order = await request(app)
      .post('/api/v1/orders')
      .set(auth())
      .send({ shippingAddress: address, paymentMethod: 'card', paymentToken: 'tok_fail' });
    expect(order.status).toBe(402);
    const failed = (await request(app).get('/api/v1/orders').set(auth())).body.data[0];
    await request(app).post(`/api/v1/orders/${failed.orderNumber}/cancel`).set(auth())
      .send({ reason: 'Changed my mind' }).expect(409);
    expect(await Product.findById(product._id)).toMatchObject({
      stock: product.stock, soldCount: product.soldCount,
    });
    // Cart is preserved so the user can retry.
    const cart = await request(app).get('/api/v1/cart').set(auth());
    expect(cart.body.data.items.length).toBe(1);
  });

  it('supports COD and allows cancellation with restock', async () => {
    await request(app).post('/api/v1/cart/items').set(auth()).send({ productId: product._id, quantity: 1 });
    const order = await request(app)
      .post('/api/v1/orders')
      .set(auth())
      .send({ shippingAddress: address, paymentMethod: 'cod' });
    expect(order.status).toBe(201);
    const { orderNumber } = order.body.data;

    const cancel = () => request(app)
      .post(`/api/v1/orders/${orderNumber}/cancel`)
      .set(auth())
      .send({ reason: 'Changed my mind' });
    const attempts = await Promise.all([cancel(), cancel()]);
    expect(attempts.filter((res) => res.status === 200)).toHaveLength(1);
    expect(attempts.some((res) => [400, 409].includes(res.status))).toBe(true);
    const cancelled = attempts.find((res) => res.status === 200);
    expect(cancelled.body.data.status).toBe('cancelled');

    const after = await request(app).get(`/api/v1/products/${product.slug}`);
    expect(after.body.data.stock).toBe(product.stock);
  });

  it('synchronizes cart on merge without accumulating quantities on repeated calls', async () => {
    const res1 = await request(app)
      .post('/api/v1/cart/merge')
      .set(auth())
      .send({ items: [{ productId: product._id, quantity: 1 }] });
    expect(res1.status).toBe(200);
    expect(res1.body.data.items[0].quantity).toBe(1);
    expect(res1.body.data.summary.subtotal).toBe(product.price);

    const res2 = await request(app)
      .post('/api/v1/cart/merge')
      .set(auth())
      .send({ items: [{ productId: product._id, quantity: 1 }] });
    expect(res2.status).toBe(200);
    expect(res2.body.data.items[0].quantity).toBe(1);
    expect(res2.body.data.summary.subtotal).toBe(product.price);

    for (let i = 0; i < 4; i++) {
      await request(app)
        .post('/api/v1/cart/merge')
        .set(auth())
        .send({ items: [{ productId: product._id, quantity: 1 }] });
    }
    const finalCart = await request(app).get('/api/v1/cart').set(auth());
    expect(finalCart.body.data.items[0].quantity).toBe(1);
    expect(finalCart.body.data.summary.subtotal).toBe(product.price);
  });

  it('toggles the wishlist', async () => {
    const add = await request(app).post('/api/v1/wishlist/toggle').set(auth()).send({ productId: product._id });
    expect(add.body.data.added).toBe(true);
    expect(add.body.data.items.length).toBe(1);

    const remove = await request(app).post('/api/v1/wishlist/toggle').set(auth()).send({ productId: product._id });
    expect(remove.body.data.added).toBe(false);
  });
});
