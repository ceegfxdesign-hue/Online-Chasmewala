/**
 * Cart business logic. The cart is server-authoritative for logged-in users:
 * prices are re-derived from the live product on every read so stale client
 * prices can never be trusted. Supports a merge operation for guest→user login.
 */
import { cartRepository, productRepository, settingsRepository } from '../repositories/index.js';
import { ApiError } from '../utils/ApiError.js';
import { DEFAULT_FRAME_LENS_CONFIGURATION } from '../constants/frameLenses.js';

async function getOrCreate(userId) {
  let cart = await cartRepository.findOne({ user: userId });
  if (!cart) cart = await cartRepository.create({ user: userId, items: [] });
  return cart;
}

async function resolveLensOption(product, input, configuration) {
  if (!input) return undefined;

  if (product.contactLens) {
    const contactMatch = /^contact-[a-z-]+-(with-power|zero-power)-(\d+)-(\d+)$/.exec(input.type || '');
    const packageMatch = /^contact-(\d+)$/.exec(input.packageId || '');
    if (!contactMatch || !packageMatch || Number(contactMatch[2]) !== Number(packageMatch[1])) return null;
    const powerMode = contactMatch[1];
    const packIndex = Number(packageMatch[1]);
    const colorIndex = Number(contactMatch[3]);
    const modes = product.contactLens.powerModes?.length
      ? product.contactLens.powerModes
      : ['with-power'];
    const pack = product.contactLens.packOptions?.[packIndex];
    const color = product.contactLens.availableColors?.[colorIndex];
    if (!modes.includes(powerMode) || !pack || (colorIndex > 0 && !color)) return null;
    return {
      type: contactMatch[0],
      baseType: powerMode,
      packageId: `contact-${packIndex}`,
      label: [powerMode === 'with-power' ? 'With Power' : 'Zero Power', pack.label].filter(Boolean).join(' · '),
      price: Math.max(0, Number(pack.price ?? product.price) - Number(product.price)),
    };
  }

  if (!input.packageId && product.lensOptions?.length) {
    const option = product.lensOptions.find((candidate) => candidate.type === input.type);
    if (option) return { type: option.type, label: option.label, subtitle: option.subtitle, price: option.price || 0 };
  }

  const modeId = input.baseType || String(input.type || '').split(':')[0];
  if (!/^[a-z0-9-]{1,60}$/.test(modeId)) return null;
  let lensConfiguration = configuration;
  if (!lensConfiguration) {
    const savedSettings = await settingsRepository.findOne({ key: 'global' });
    lensConfiguration = savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;
  }
  const mode = lensConfiguration.powerTypes?.find((item) => item.id === modeId && item.isActive !== false);
  if (!mode) return null;

  if (modeId === 'frame-only') {
    return { type: modeId, baseType: modeId, label: mode.label, subtitle: mode.subtitle, price: Number(mode.price || 0) };
  }

  const packageId = input.packageId;
  if (!packageId || !/^[a-z0-9-]{1,60}$/.test(packageId)) return null;
  const pack = lensConfiguration.packages?.find((item) => item.id === packageId && item.isActive !== false);
  if (!pack || !pack.powerTypes?.includes(modeId)) return null;
  if (product.availableLensPackages?.length && !product.availableLensPackages.includes(packageId)) return null;

  return {
    type: `${modeId}:${packageId}`,
    baseType: modeId,
    packageId,
    label: [mode.label, pack.name].filter(Boolean).join(' · '),
    subtitle: pack.description || mode.subtitle || '',
    price: Number(mode.price || 0) + Number(pack.price || 0),
  };
}

/** Hydrate cart items with live product data and compute totals. */
async function hydrate(cart) {
  const ids = cart.items.map((i) => i.product);
  const products = await productRepository.find(
    { _id: { $in: ids } },
    { populate: 'brand', lean: true }
  );
  const map = Object.fromEntries(products.map((p) => [String(p._id), p]));
  const savedSettings = await settingsRepository.findOne({ key: 'global' });
  const lensConfiguration = savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;

  const items = [];
  let removed = false;
  let invalidLensSelection = false;
  for (const item of cart.items) {
    const product = map[String(item.product)];
    if (!product || !product.isActive) {
      removed = true;
      continue;
    }
    const hasLensSelection = Boolean(item.lensOption?.type || item.lensOption?.packageId || item.lensOption?.baseType);
    const lensOption = hasLensSelection ? await resolveLensOption(product, item.lensOption, lensConfiguration) : undefined;
    if (hasLensSelection && !lensOption) invalidLensSelection = true;
    const lensPrice = lensOption?.price || 0;
    items.push({
      _id: item._id,
      product: {
        _id: product._id,
        name: product.name,
        slug: product.slug,
        image: product.images?.[0],
        brand: product.brand?.name,
        stock: product.stock,
      },
      variantId: item.variantId,
      color: item.color,
      quantity: item.quantity,
      unitPrice: product.price + lensPrice,
      basePrice: product.price,
      mrp: product.mrp,
      lensOption,
      prescription: item.prescription,
      lineTotal: (product.price + lensPrice) * item.quantity,
      inStock: product.stock >= item.quantity,
    });
  }

  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const mrpTotal = items.reduce((s, i) => s + i.mrp * i.quantity, 0);
  return {
    items,
    summary: {
      itemCount: items.reduce((s, i) => s + i.quantity, 0),
      subtotal,
      mrpTotal,
      savings: Math.max(0, mrpTotal - subtotal),
    },
    coupon: cart.coupon?.code ? cart.coupon : null,
    _removedUnavailable: removed,
    _invalidLensSelection: invalidLensSelection,
  };
}

export const cartService = {
  async get(userId) {
    const cart = await getOrCreate(userId);
    return hydrate(cart);
  },

  async addItem(userId, payload) {
    const product = await productRepository.findById(payload.productId).lean();
    if (!product || !product.isActive) throw ApiError.notFound('Product not found');
    if (product.stock <= 0) throw ApiError.badRequest('This product is out of stock');

    const cart = await getOrCreate(userId);
    const savedSettings = await settingsRepository.findOne({ key: 'global' });
    const lensOption = await resolveLensOption(
      product,
      payload.lensOption,
      savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION
    );
    if (payload.lensOption && !lensOption) throw ApiError.unprocessable('Selected lens option is not available for this product');

    const keyMatch = (i) =>
      String(i.product) === String(payload.productId) &&
      String(i.variantId || '') === String(payload.variantId || '') &&
      (i.lensOption?.type || '') === (lensOption?.type || '');

    const existing = cart.items.find(keyMatch);
    const qty = payload.quantity || 1;
    if (existing) {
      existing.quantity = Math.min(existing.quantity + qty, product.stock);
    } else {
      cart.items.push({
        product: payload.productId,
        variantId: payload.variantId,
        color: payload.color,
        quantity: Math.min(qty, product.stock),
        price: product.price,
        lensOption,
        prescription: payload.prescription,
      });
    }
    await cart.save();
    return hydrate(cart);
  },

  async updateItem(userId, itemId, quantity) {
    const cart = await getOrCreate(userId);
    const item = cart.items.id(itemId);
    if (!item) throw ApiError.notFound('Cart item not found');
    if (quantity <= 0) {
      item.deleteOne();
    } else {
      const product = await productRepository.findById(item.product).lean();
      item.quantity = Math.min(quantity, product?.stock ?? quantity);
    }
    await cart.save();
    return hydrate(cart);
  },

  async removeItem(userId, itemId) {
    const cart = await getOrCreate(userId);
    const item = cart.items.id(itemId);
    if (item) item.deleteOne();
    await cart.save();
    return hydrate(cart);
  },

  async clear(userId) {
    const cart = await getOrCreate(userId);
    cart.items = [];
    cart.coupon = undefined;
    await cart.save();
    return hydrate(cart);
  },

  /**
   * Synchronize / merge client cart items into the user's server cart.
   * Authoritatively updates line items to match the client's current cart selection,
   * validating product existence, stock bounds, and lens options without accumulative duplication.
   */
  async merge(userId, guestItems = []) {
    const cart = await getOrCreate(userId);
    const newItems = [];
    const savedSettings = await settingsRepository.findOne({ key: 'global' });
    const lensConfiguration = savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;

    for (const gi of guestItems) {
      const product = await productRepository.findById(gi.productId).lean();
      if (!product || !product.isActive) continue;

      const lensOption = await resolveLensOption(product, gi.lensOption, lensConfiguration);
      if (gi.lensOption && !lensOption) continue;

      const qty = Math.max(1, Number(gi.quantity) || 1);

      const existing = newItems.find(
        (i) =>
          String(i.product) === String(product._id) &&
          String(i.variantId || '') === String(gi.variantId || '') &&
          (i.lensOption?.type || '') === (lensOption?.type || '')
      );

      if (existing) {
        existing.quantity = Math.min(existing.quantity + qty, product.stock);
      } else {
        newItems.push({
          product: product._id,
          variantId: gi.variantId,
          color: gi.color,
          quantity: Math.min(qty, product.stock),
          price: product.price,
          lensOption,
          prescription: gi.prescription,
        });
      }
    }

    cart.items = newItems;
    await cart.save();
    return hydrate(cart);
  },
};

export default cartService;
