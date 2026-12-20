import { createHash } from 'node:crypto';
/**
 * Order business logic: builds an order from the user's cart, applies a coupon,
 * reserves inventory, processes payment, and exposes
 * order retrieval + admin management.
 */
import mongoose from 'mongoose';
import {
  orderRepository,
  cartRepository,
  productRepository,
  settingsRepository,
  userRepository,
} from '../repositories/index.js';
import { cartService } from './cart.service.js';
import { couponService } from './coupon.service.js';
import { paymentProvider } from './providers/paymentProvider.js';
import { ApiError } from '../utils/ApiError.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { buildSearchRegex } from '../utils/adminQuery.js';
import { ORDER_STATUS, PAYMENT_STATUS, ORDER_STATUS_FLOW } from '../constants/index.js';
import { eventBus, EVENTS } from '../events/eventBus.js';

async function getSettings() {
  const doc = await settingsRepository.findOne({ key: 'global' });
  return (
    doc || {
      freeShippingThreshold: 1800,
      standardShippingFee: 79,
      expressShippingFee: 179,
      taxPercent: 0,
    }
  );
}

/** Compute shipping + tax + total for a subtotal, after discount. */
function priceOrder({ subtotal, discount, deliveryMethod, settings }) {
  const afterDiscount = Math.max(0, subtotal - discount);
  let shippingFee = 0;
  if (deliveryMethod === 'express') shippingFee = settings.expressShippingFee;
  else if (afterDiscount < settings.freeShippingThreshold)
    shippingFee = settings.standardShippingFee;

  const tax = Math.round((afterDiscount * (settings.taxPercent || 0)) / 100);
  const total = afterDiscount + shippingFee + tax;
  return { shippingFee, tax, total };
}

// Distinct prescriptions can consume the same product's stock.
function checkoutQuantities(items) {
  const quantities = new Map();
  for (const item of items) {
    const id = String(item.product._id);
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1)
      throw ApiError.conflict('Invalid quantity. Review your cart.');
    const total = (quantities.get(id) || 0) + item.quantity;
    if (!item.inStock || total > item.product.stock)
      throw ApiError.conflict(item.product.name + ' is out of stock');
    quantities.set(id, total);
  }
  return quantities;
}

export const orderService = {
  /** Preview pricing without creating an order (used by the checkout summary). */
  async quote(userId, { couponCode, deliveryMethod = 'standard' } = {}) {
    const cart = await cartService.get(userId);
    if (!cart.items.length) throw ApiError.badRequest('Your cart is empty');
    if (cart._invalidLensSelection) throw ApiError.unprocessable(cart._invalidLensSelection);
    if (cart._removedUnavailable)
      throw ApiError.conflict('A product is no longer available. Review your cart.');
    checkoutQuantities(cart.items);

    const subtotal = cart.summary.subtotal;
    let discount = 0;
    let coupon = null;
    if (couponCode) {
      const res = await couponService.validate({ code: couponCode, subtotal, userId });
      discount = res.discount;
      coupon = res.coupon.code;
    }
    const settings = await getSettings();
    const { shippingFee, tax, total } = priceOrder({
      subtotal,
      discount,
      deliveryMethod,
      settings,
    });

    // Bind confirmation to this cart revision and live amounts, never to client prices.
    const quoteId = createHash('sha256')
      .update(
        JSON.stringify([
          userId,
          deliveryMethod,
          coupon,
          subtotal,
          discount,
          shippingFee,
          tax,
          total,
          cart.items.map((i) => [i._id, i.quantity, i.basePrice, i.lensOption]),
        ])
      )
      .digest('hex');
    return {
      quoteId,
      requiresConfirmation:
        cart._pricesChanged || cart.items.some((i) => i.lensOption?.charges?.length),
      items: cart.items,
      pricing: {
        subtotal,
        discount,
        couponCode: coupon,
        shippingFee,
        tax,
        total,
        savings: cart.summary.savings + discount,
      },
      deliveryMethod,
      freeShippingThreshold: settings.freeShippingThreshold,
    };
  },

  async confirmedQuote(userId, payload) {
    const quoted = await this.quote(userId, payload);
    if ((payload.quoteId || quoted.requiresConfirmation) && payload.quoteId !== quoted.quoteId)
      throw ApiError.conflict(
        'Cart or pricing changed. Review the updated total before placing your order.'
      );
    return quoted;
  },

  async createPaymentIntent(userId, payload) {
    const quoted = await this.confirmedQuote(userId, payload);
    if (!quoted.items || quoted.items.length === 0) {
      throw ApiError.badRequest('Your cart is empty');
    }
    const total = quoted.pricing.total;
    const tempReceipt = `rcpt_${Date.now()}_${String(userId).slice(-6)}`;
    const intent = await paymentProvider.createIntent({
      amount: total,
      currency: 'INR',
      orderNumber: tempReceipt,
    });
    if (intent.provider === 'razorpay') {
      await cartRepository.updateOne(
        { user: userId },
        { paymentIntent: { quoteId: quoted.quoteId, gatewayOrderId: intent.orderId } }
      );
    }
    return {
      ...intent,
      pricing: quoted.pricing,
    };
  },

  async create(userId, payload) {
    const { shippingAddress, deliveryMethod = 'standard', paymentMethod, paymentToken } = payload;

    const cart = await cartRepository.findOne({ user: userId });
    if (!cart || cart.items.length === 0) throw ApiError.badRequest('Your cart is empty');

    const hydrated = await this.confirmedQuote(userId, payload);
    const {
      subtotal,
      discount,
      couponCode: appliedCoupon,
      shippingFee,
      tax,
      total,
    } = hydrated.pricing;

    const expectedOrderId =
      paymentMethod !== 'cod' && cart.paymentIntent?.quoteId === hydrated.quoteId
        ? cart.paymentIntent.gatewayOrderId
        : undefined;

    // Build order items as snapshots.
    const items = hydrated.items.map((i) => ({
      product: i.product._id,
      name: i.product.name,
      slug: i.product.slug,
      image: i.product.image,
      color: i.color,
      quantity: i.quantity,
      price: i.basePrice,
      lensOption: i.lensOption,
      prescription: i.prescription,
    }));

    const estimatedDeliveryAt = new Date();
    estimatedDeliveryAt.setDate(
      estimatedDeliveryAt.getDate() + (deliveryMethod === 'express' ? 3 : 6)
    );

    // Claim each product once in stable order, even on standalone MongoDB.
    const quantities = checkoutQuantities(hydrated.items);
    const reserved = [];
    let order;
    try {
      for (const id of [...quantities.keys()].sort()) {
        const quantity = quantities.get(id);
        const result = await productRepository.model.updateOne(
          { _id: id, isActive: true, stock: { $gte: quantity } },
          { $inc: { stock: -quantity, soldCount: quantity } }
        );
        if (!result.matchedCount)
          throw ApiError.conflict('Stock changed. Review your cart before checking out.');
        reserved.push({ id, quantity });
      }

      // Create the order (pending) first so we have an order number for payment.
      order = await orderRepository.create({
        user: userId,
        items,
        shippingAddress,
        pricing: { subtotal, discount, couponCode: appliedCoupon, shippingFee, tax, total },
        payment: {
          method: paymentMethod,
          gatewayOrderId: expectedOrderId,
          status: PAYMENT_STATUS.PENDING,
        },
        deliveryMethod,
        estimatedDeliveryAt,
        status: ORDER_STATUS.PENDING,
      });

      // Process payment. COD is confirmed without capture.
      let paid = paymentMethod === 'cod';
      if (paymentMethod !== 'cod') {
        const result = await paymentProvider.capture({
          orderNumber: order.orderNumber,
          method: paymentMethod,
          token: paymentToken,
          expectedOrderId,
          amount: total,
        });
        paid = result.status === 'paid';
        if (paid && result.provider === 'razorpay') {
          const claimed = await cartRepository.updateOne(
            {
              user: userId,
              'paymentIntent.gatewayOrderId': expectedOrderId,
              'paymentIntent.quoteId': hydrated.quoteId,
            },
            { $unset: { paymentIntent: 1 } }
          );
          if (!claimed)
            throw ApiError.conflict(
              'Payment already processed or checkout changed. Check your orders.'
            );
        }
        order.payment.status = paid ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.FAILED;
        order.payment.transactionId = result.transactionId;
        order.payment.provider = result.provider;
        if (paid) order.payment.paidAt = result.paidAt || new Date();
      }

      if (!paid) {
        order.status = ORDER_STATUS.PENDING;
        await order.save();
        throw new ApiError(402, 'Payment failed. Please try another method.', [
          { field: 'payment', message: 'Payment was declined' },
        ]);
      }

      // Confirm order.
      order.status = ORDER_STATUS.CONFIRMED;
      order.timeline.push({
        status: ORDER_STATUS.CONFIRMED,
        note: paymentMethod === 'cod' ? 'Order confirmed (COD)' : 'Payment received',
      });
      await order.save();
    } catch (error) {
      // Only release successful claims. Post-confirmation work below must
      // never release inventory belonging to a confirmed order.
      await Promise.all(
        reserved.map(({ id, quantity }) =>
          productRepository.model.updateOne(
            { _id: id },
            { $inc: { stock: quantity, soldCount: -quantity } }
          )
        )
      );
      throw error;
    }

    const updatedProducts = await Promise.all(
      reserved.map(({ id }) => productRepository.findById(id))
    );
    updatedProducts.forEach((product) => {
      if (product && product.stock <= product.lowStockThreshold) {
        eventBus.emitEvent(EVENTS.LOW_STOCK, { productId: product._id, stock: product.stock });
      }
    });

    if (appliedCoupon) await couponService.redeem({ code: appliedCoupon, userId });

    // Clear the cart.
    cart.items = [];
    cart.coupon = undefined;
    cart.paymentIntent = undefined;
    await cart.save();

    eventBus.emitEvent(EVENTS.ORDER_PLACED, {
      orderNumber: order.orderNumber,
      userId,
      orderId: order._id,
    });

    return order.toObject();
  },

  async listMine(userId, query = {}) {
    const { page, limit, skip } = getPagination(query, { defaultLimit: 10, maxLimit: 50 });
    const filter = { user: userId };
    if (query.status) filter.status = query.status;
    const { data, total } = await orderRepository.paginate(filter, {
      sort: { createdAt: -1 },
      skip,
      limit,
    });
    return { data, meta: buildMeta({ page, limit, total }) };
  },

  async getMine(userId, orderNumber) {
    const order = await orderRepository.findByNumber(orderNumber, { user: userId });
    if (!order) throw ApiError.notFound('Order not found');
    return order.toObject();
  },

  async cancel(userId, orderNumber, reason) {
    const order = await orderRepository.findByNumber(orderNumber, { user: userId });
    if (!order) throw ApiError.notFound('Order not found');
    if (
      [ORDER_STATUS.SHIPPED, ORDER_STATUS.OUT_FOR_DELIVERY, ORDER_STATUS.DELIVERED].includes(
        order.status
      )
    ) {
      throw ApiError.badRequest('This order can no longer be cancelled');
    }
    if (order.status === ORDER_STATUS.CANCELLED)
      throw ApiError.badRequest('Order is already cancelled');

    // Pending/declined checkouts have no committed inventory to return.
    if (order.status === ORDER_STATUS.PENDING)
      throw ApiError.conflict('Only confirmed orders can be cancelled.');
    order.$where = { status: order.status };
    order.status = ORDER_STATUS.CANCELLED;
    order.cancelledAt = new Date();
    order.cancelReason = reason;
    order.timeline.push({
      status: ORDER_STATUS.CANCELLED,
      note: reason || 'Cancelled by customer',
    });
    if (order.payment.status === PAYMENT_STATUS.PAID)
      order.payment.status = PAYMENT_STATUS.REFUNDED;
    try {
      await order.save();
    } catch (error) {
      if (error.name === 'DocumentNotFoundError' || error.name === 'VersionError')
        throw ApiError.conflict('Order status changed. Refresh your orders.');
      throw error;
    }

    // Restock.
    await Promise.all(
      order.items.map((i) =>
        productRepository.model.updateOne(
          { _id: i.product },
          { $inc: { stock: i.quantity, soldCount: -i.quantity } }
        )
      )
    );
    eventBus.emitEvent(EVENTS.ORDER_CANCELLED, {
      orderNumber: order.orderNumber,
      userId,
      orderId: order._id,
    });
    return order.toObject();
  },

  // ── Admin ──────────────────────────────────────────────────────────────────
  async adminList(query = {}) {
    const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 100 });
    const filter = {};
    if (query.status) filter.status = query.status;
    const rx = buildSearchRegex(query.search);
    if (rx) {
      const matchingUsers = await userRepository.find(
        { $or: [{ name: rx }, { email: rx }, { phone: rx }] },
        { select: '_id', lean: true }
      );
      const orClauses = [
        { orderNumber: rx },
        { 'shippingAddress.fullName': rx },
        { 'shippingAddress.phone': rx },
      ];
      const trimmedSearch = query.search.trim();
      if (mongoose.isValidObjectId(trimmedSearch)) {
        orClauses.push({ _id: trimmedSearch });
      }
      if (matchingUsers.length) {
        orClauses.push({ user: { $in: matchingUsers.map((u) => u._id) } });
      }
      filter.$or = orClauses;
    }
    const { data, total } = await orderRepository.paginate(filter, {
      sort: { createdAt: -1 },
      skip,
      limit,
      populate: { path: 'user', select: 'name email phone' },
    });
    return { data, meta: buildMeta({ page, limit, total }) };
  },

  async updateStatus(orderId, status, note, tracking) {
    if (!ORDER_STATUS_FLOW.includes(status) && status !== ORDER_STATUS.CANCELLED) {
      throw ApiError.badRequest('Invalid order status');
    }
    const order = await orderRepository.findById(orderId);
    if (!order) throw ApiError.notFound('Order not found');
    order.status = status;
    if (tracking) order.tracking = tracking;
    order.timeline.push({ status, note });
    if (status === ORDER_STATUS.DELIVERED) {
      order.deliveredAt = new Date();
      if (order.payment.method === 'cod') order.payment.status = PAYMENT_STATUS.PAID;
    }
    await order.save();
    eventBus.emitEvent(EVENTS.ORDER_STATUS_CHANGED, { orderId, status });
    return order.toObject();
  },
};

export default orderService;
