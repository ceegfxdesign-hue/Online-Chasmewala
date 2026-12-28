/**
 * Cart business logic. The cart is server-authoritative for logged-in users:
 * prices are re-derived from the live product on every read so stale client
 * prices can never be trusted. Supports a merge operation for guest→user login.
 */
import { cartRepository, productRepository, settingsRepository } from '../repositories/index.js';
import { pricePrescription } from './frameLensPricing.js';
import { ApiError } from '../utils/ApiError.js';
import { DEFAULT_FRAME_LENS_CONFIGURATION } from '../constants/frameLenses.js';
import {
  resolveProductType,
  isProductEligibleForLensPackages,
  isPackageAllowedForProduct,
} from '../utils/lensPackageEligibility.js';

async function getOrCreate(userId) {
  let cart = await cartRepository.findOne({ user: userId });
  if (!cart) cart = await cartRepository.create({ user: userId, items: [] });
  return cart;
}

async function resolveLensOption(product, input, configuration) {
  if (!input) return undefined;

  const productType = resolveProductType(product);
  let lensConfiguration = configuration;
  const getLensConfiguration = async () => {
    if (!lensConfiguration) {
      const savedSettings = await settingsRepository.findOne({ key: 'global' });
      lensConfiguration = savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;
    }
    return lensConfiguration;
  };

  if (productType === 'contact-lenses') {
    const contactMatch =
      /^contact-[a-z-]+-(with-power|zero-power)-(\d+)-(\d+)(?::([a-z0-9-]+))?$/.exec(
        input.type || ''
      );
    if (!contactMatch) return null;

    const powerMode = contactMatch[1];
    const packIndex = Number(contactMatch[2]);
    const colorIndex = Number(contactMatch[3]);
    const typePackageId = contactMatch[4];
    const contactKind = product.contactLens?.kind || 'clear';
    const allowedModes = product.contactLens?.powerModes?.length
      ? product.contactLens.powerModes
      : contactKind === 'solution' || contactKind === 'accessory'
        ? ['zero-power']
        : ['with-power'];
    if (!allowedModes.includes(powerMode)) return null;

    const packOptions = product.contactLens?.packOptions || [];
    const pack = packOptions.length > 0 ? packOptions[packIndex] : null;
    if (packOptions.length > 0 && !pack) return null;
    if (packOptions.length === 0 && packIndex !== 0) return null;

    const color = product.contactLens?.availableColors?.[colorIndex];
    if (colorIndex > 0 && !color) return null;

    const inputPackageId = input.packageId || '';
    const isContactPackId = /^contact-(\d+)$/.test(inputPackageId);
    if (isContactPackId && Number(inputPackageId.slice('contact-'.length)) !== packIndex) {
      return null;
    }

    const requestedLensPackageId =
      typePackageId || (inputPackageId && !isContactPackId ? inputPackageId : '');
    if (typePackageId && inputPackageId && inputPackageId !== typePackageId) {
      return null;
    }

    const packDelta = pack
      ? Math.max(0, Number(pack.price ?? product.price) - Number(product.price))
      : 0;

    if (requestedLensPackageId) {
      if (!/^[a-z0-9-]{1,60}$/.test(requestedLensPackageId)) return null;
      if (!isProductEligibleForLensPackages(product)) return null;

      const config = await getLensConfiguration();
      const lensPack = config.packages?.find(
        (item) => item.id === requestedLensPackageId && item.isActive !== false
      );
      if (!isPackageAllowedForProduct(lensPack, product)) return null;

      if (lensPack.powerTypes?.length) {
        const powerCompatible =
          powerMode === 'zero-power'
            ? lensPack.powerTypes.includes('zero-power')
            : lensPack.powerTypes.includes('single-vision') ||
              lensPack.powerTypes.includes('with-power');
        if (!powerCompatible) return null;
      }

      return {
        type: `contact-${contactKind}-${powerMode}-${packIndex}-${colorIndex}:${lensPack.id}`,
        baseType: powerMode,
        packageId: lensPack.id,
        label: [
          powerMode === 'with-power' ? 'With Power' : 'Zero Power',
          pack?.label,
          lensPack.name,
        ]
          .filter(Boolean)
          .join(' · '),
        subtitle: lensPack.description || '',
        price: packDelta + Number(lensPack.price || 0),
      };
    }

    if (packOptions.length > 0 && !isContactPackId) return null;

    return {
      type: contactMatch[0],
      baseType: powerMode,
      packageId: pack ? `contact-${packIndex}` : undefined,
      label: [powerMode === 'with-power' ? 'With Power' : 'Zero Power', pack?.label]
        .filter(Boolean)
        .join(' · '),
      price: packDelta,
    };
  }

  if (!isProductEligibleForLensPackages(product)) return null;

  const modeId = input.baseType || String(input.type || '').split(':')[0];
  if (!/^[a-z0-9-]{1,60}$/.test(modeId)) return null;
  const activeConfiguration = await getLensConfiguration();
  const mode = activeConfiguration.powerTypes?.find(
    (item) => item.id === modeId && item.isActive !== false
  );
  if (!mode) {
    // Legacy product options must never shadow a configured (even disabled) type.
    if (
      input.packageId ||
      input.baseType ||
      activeConfiguration.powerTypes.some((t) => t.id === modeId)
    )
      return null;
    const option = product.lensOptions?.find((o) => o.type === input.type);
    return option
      ? {
          type: option.type,
          label: option.label,
          subtitle: option.subtitle,
          price: option.price || 0,
        }
      : null;
  }

  if (modeId === 'frame-only') {
    return {
      type: modeId,
      baseType: modeId,
      label: mode.label,
      subtitle: mode.subtitle,
      price: Number(mode.price || 0),
    };
  }

  const packageId = input.packageId;
  if (!packageId || !/^[a-z0-9-]{1,60}$/.test(packageId)) return null;
  const pack = activeConfiguration.packages?.find(
    (item) => item.id === packageId && item.isActive !== false
  );
  if (!pack || (pack.powerTypes?.length && !pack.powerTypes.includes(modeId))) return null;
  if (!isPackageAllowedForProduct(pack, product)) return null;

  return {
    type: `${modeId}:${packageId}`,
    baseType: modeId,
    packageId,
    label: [mode.label, pack.name].filter(Boolean).join(' · '),
    subtitle: pack.description || mode.subtitle || '',
    price: Number(mode.price || 0) + Number(pack.price || 0),
  };
}

function samePrescription(left, right) {
  if (!left?.method || !right?.method) return !left?.method && !right?.method;
  if (left.method !== right.method || left.method === 'upload') return false;
  const entries = (rx) =>
    JSON.stringify(
      [...(rx.values instanceof Map ? rx.values : Object.entries(rx.values || {}))].sort(
        ([a], [b]) => a.localeCompare(b)
      )
    );
  return entries(left) === entries(right);
}

// Resolve product eligibility and prices once for previews and every cart write/read.
async function priceLine(product, input, rx, config, {preview = false, stored = false} = {}) {
  const option = await resolveLensOption(product, input, config);
  if (input && !option) throw ApiError.unprocessable('Selected lens option is no longer available');
  if (resolveProductType(product) === 'contact-lenses')
    return { lensOption: option, prescription: rx };
  const mode = option?.baseType && config.powerTypes.find((t) => t.id === option.baseType);
  if (!mode) {
    if (rx?.method) throw ApiError.unprocessable('Select a prescription power type');
    return { lensOption: option };
  }
  if ((input.type && input.type !== option.type) || input.packageId !== option.packageId)
    throw ApiError.unprocessable('Inconsistent lens selection');
  if (!mode.requiresPrescription && rx?.method)
    throw ApiError.unprocessable('Prescription not applicable to this power type');
  if (!stored && !preview && rx?.method === 'later')
    throw ApiError.unprocessable('Enter your prescription or upload the file.');
  if (!preview && rx?.method === 'upload' && (!rx.fileData || !rx.mimeType))
    throw ApiError.unprocessable('Upload the complete prescription file');
  const { values, ...pricing } = pricePrescription(config, mode, rx, option.packageId);
  const lensOption = {
    ...option,
    ...pricing,
    modePrice: mode.price,
    packagePrice: config.packages.find((p) => p.id === option.packageId)?.price || 0,
    price: Number((option.price + pricing.powerPrice).toFixed(2)),
  };
  return { lensOption, prescription: values ? { method: 'manual', values } : rx };
}

/** Hydrate cart items with live product data and compute totals. */
async function hydrate(cart) {
  const ids = cart.items.map((i) => i.product);
  const products = await productRepository.find(
    { _id: { $in: ids } },
    { populate: [{ path: 'brand' }, { path: 'category', select: 'name slug' }], lean: true }
  );
  const map = Object.fromEntries(products.map((p) => [String(p._id), p]));
  const savedSettings = await settingsRepository.findOne({ key: 'global' });
  const lensConfiguration =
    savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;

  const items = [];
  let removed = false;
  let pricesChanged = false;
  let selectionError;
  for (const item of cart.items) {
    const product = map[String(item.product)];
    if (!product || !product.isActive) {
      removed = true;
      continue;
    }
    const hasLensSelection = Boolean(
      item.lensOption?.type || item.lensOption?.packageId || item.lensOption?.baseType
    );
    const stored = item.toObject({ flattenMaps: true });
    let { lensOption, prescription } = stored;
    let unavailable;
    try {
      ({ lensOption, prescription } = await priceLine(
        product,
        hasLensSelection ? item.lensOption : undefined,
        prescription?.method ? prescription : undefined,
        lensConfiguration,
        {stored:true}
      ));
    } catch (error) {
      if (error.statusCode !== 422) throw error;
      // Keep invalid lines visible for removal, but never quote them for payment.
      selectionError = unavailable = error.message;
    }
    const lensPrice = lensOption?.price || 0;
    if (product.price !== item.price || lensPrice !== (item.lensOption?.price || 0))
      pricesChanged = true;
    const unitPrice = Number((product.price + lensPrice).toFixed(2));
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
      unitPrice,
      basePrice: product.price,
      mrp: product.mrp,
      lensOption,
      prescription,
      lineTotal: Number((unitPrice * item.quantity).toFixed(2)),
      unavailable,
      inStock: !unavailable && product.stock >= item.quantity,
    });
  }

  const subtotal = Number(items.reduce((s, i) => s + i.lineTotal, 0).toFixed(2));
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
    _invalidLensSelection: selectionError,
    _pricesChanged: pricesChanged,
  };
}

export const cartService = {
  async lensQuote(productId, { baseType, packageId, prescription }) {
    const product = await productRepository
      .findById(productId, { populate: { path: 'category', select: 'name slug' } })
      .lean();
    if (!product?.isActive) throw ApiError.notFound('Product not found');
    const settings = await settingsRepository.findOne({ key: 'global' });
    const config = settings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;
    const { lensOption } = await priceLine(
      product,
      { baseType, packageId },
      prescription,
      config,
      {preview:true}
    );
    if (!lensOption?.baseType) throw ApiError.unprocessable('Invalid lens selection');
    const { modePrice, packagePrice, powerPrice, charges, price: lensPrice } = lensOption;
    return {
      modePrice,
      packagePrice,
      powerPrice,
      charges,
      framePrice: product.price,
      lensPrice,
      unitPrice: Number((product.price + lensPrice).toFixed(2)),
    };
  },
  async get(userId) {
    const cart = await getOrCreate(userId);
    return hydrate(cart);
  },

  async addItem(userId, payload) {
    const product = await productRepository
      .findById(payload.productId, { populate: { path: 'category', select: 'name slug' } })
      .lean();
    if (!product || !product.isActive) throw ApiError.notFound('Product not found');
    if (product.stock <= 0) throw ApiError.badRequest('This product is out of stock');

    const cart = await getOrCreate(userId);
    const savedSettings = await settingsRepository.findOne({ key: 'global' });
    const { lensOption, prescription } = await priceLine(
      product,
      payload.lensOption,
      payload.prescription,
      savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION
    );

    const keyMatch = (i) =>
      String(i.product) === String(payload.productId) &&
      String(i.variantId || '') === String(payload.variantId || '') &&
      (i.lensOption?.type || '') === (lensOption?.type || '') &&
      samePrescription(i.prescription, prescription);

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
        prescription,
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
    const lensConfiguration =
      savedSettings?.frameLensConfiguration || DEFAULT_FRAME_LENS_CONFIGURATION;

    for (const gi of guestItems) {
      const product = await productRepository
        .findById(gi.productId, { populate: { path: 'category', select: 'name slug' } })
        .lean();
      if (!product?.isActive) throw ApiError.unprocessable('A cart product is no longer available');
      const { lensOption, prescription } = await priceLine(
        product,
        gi.lensOption,
        gi.prescription,
        lensConfiguration,
        {stored: gi.prescription?.method==='later' && cart.items.some(item=>
          item.prescription?.method==='later' && String(item.product)===String(gi.productId) &&
          item.lensOption?.type===gi.lensOption?.type && item.quantity >= (gi.quantity||1)
        )}
      );

      const qty = Math.max(1, Number(gi.quantity) || 1);

      const existing = newItems.find(
        (i) =>
          String(i.product) === String(product._id) &&
          String(i.variantId || '') === String(gi.variantId || '') &&
          (i.lensOption?.type || '') === (lensOption?.type || '') &&
          samePrescription(i.prescription, prescription)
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
          prescription,
        });
      }
    }

    cart.items = newItems;
    await cart.save();
    return hydrate(cart);
  },
};

export default cartService;
