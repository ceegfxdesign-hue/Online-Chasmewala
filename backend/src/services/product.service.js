/**
 * Product catalog business logic: filtered/sorted/paginated listings, search,
 * detail lookups, related products, filter facets, and admin CRUD.
 */
import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import {
  productRepository,
  categoryRepository,
  brandRepository,
  settingsRepository,
} from '../repositories/index.js';
import { LENS_PACKAGE_PRODUCT_TYPES } from '../constants/frameLenses.js';
import { getPackageEnabledProductTypes } from '../utils/lensPackageEligibility.js';
import { ApiError } from '../utils/ApiError.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { buildSearchRegex } from '../utils/adminQuery.js';

const SORT_MAP = {
  newest: { createdAt: -1, _id: 1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: 1 },
  rating: { rating: -1, numReviews: -1, _id: 1 },
  popular: { soldCount: -1, _id: 1 },
  discount: { discountPercent: -1, _id: 1 },
  relevance: { score: { $meta: 'textScore' }, soldCount: -1, _id: 1 },
};

function seededRank(seed, id) {
  return createHash('sha256').update(`${seed}:${id}`).digest().readBigUInt64BE(0);
}

/**
 * Deterministically order product IDs by a per-visit seed so pagination,
 * re-renders, and subset filtering preserve the same relative random order.
 */
function orderIdsRandomly(ids, seed) {
  const effectiveSeed = seed || randomUUID();
  return ids
    .map((id) => {
      const idStr = String(id);
      return { id, idStr, rank: seededRank(effectiveSeed, idStr) };
    })
    .sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.idStr.localeCompare(b.idStr)))
    .map((entry) => entry.id);
}

function reorderByIds(docs, orderedIds) {
  const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
  return orderedIds.map((id) => byId.get(String(id))).filter(Boolean);
}

const asArray = (val) =>
  Array.isArray(val) ? val : typeof val === 'string' ? val.split(',').map((v) => v.trim()) : [];

const inlineImagePattern = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i;
const imageReferencePattern = /^oc-product-image:\/\/([^/]+)\/(\d+)$/;
const variantImageReferencePattern = /^oc-product-variant-image:\/\/([^/]+)\/(\d+)\/(\d+)$/;

const isInlineImage = (image) => typeof image === 'string' && inlineImagePattern.test(image);
const imageVersion = (image) => createHash('sha256').update(image).digest('hex').slice(0, 12);
const productImageToken = (productId, image) => `${productId}@${imageVersion(image)}`;
const imageReference = (productId, index, image) =>
  `oc-product-image://${productImageToken(productId, image)}/${index}`;
const variantImageReference = (productId, variantIndex, imageIndex, image) =>
  `oc-product-variant-image://${productImageToken(productId, image)}/${variantIndex}/${imageIndex}`;

function parseProductImageToken(token) {
  const [productId, version] = String(token).split('@');
  if (!mongoose.isValidObjectId(productId)) return null;
  return { productId, version };
}

/**
 * Do not include base64 image bytes in catalog JSON responses. Card rows only
 * need a small reference; the browser fetches the actual image when it is shown.
 */
function serializeImages(product) {
  if (!product) return product;
  const result = { ...product };
  result.images = (product.images || []).map((image, index) =>
    isInlineImage(image) ? imageReference(product._id, index, image) : image
  );
  result.variants = (product.variants || []).map((variant, variantIndex) => ({
    ...variant,
    images: (variant.images || []).map((image, imageIndex) => (
      isInlineImage(image)
        ? variantImageReference(product._id, variantIndex, imageIndex, image)
        : image
    )),
  }));
  return result;
}

function restoreImageReferences(product, images = []) {
  return images.map((image) => {
    const match = typeof image === 'string' ? image.match(imageReferencePattern) : null;
    const token = match ? parseProductImageToken(match[1]) : null;
    if (!token || String(token.productId) !== String(product._id)) return image;
    const storedImage = product.images?.[Number(match[2])];
    return storedImage || image;
  });
}

function restoreVariantImageReferences(product, variants = []) {
  return variants.map((variant) => ({
    ...variant,
    images: (variant.images || []).map((image) => {
      const match = typeof image === 'string' ? image.match(variantImageReferencePattern) : null;
      const token = match ? parseProductImageToken(match[1]) : null;
      if (!token || String(token.productId) !== String(product._id)) return image;
      const storedImage = product.variants?.[Number(match[2])]?.images?.[Number(match[3])];
      return storedImage || image;
    }),
  }));
}

/** Resolve a comma-separated list of slugs (or ids) to ObjectIds. */
async function resolveRefs(repo, value) {
  const tokens = asArray(value).filter(Boolean);
  if (!tokens.length) return [];
  const ids = [];
  const slugs = [];
  tokens.forEach((t) => (mongoose.isValidObjectId(t) ? ids.push(t) : slugs.push(t)));
  if (slugs.length) {
    const docs = await repo.find({ slug: { $in: slugs } }, { select: '_id', lean: true });
    docs.forEach((d) => ids.push(d._id));
  }
  return ids;
}

async function buildFilter(query) {
  const filter = { isActive: true };

  if (query.search) filter.$text = { $search: query.search };

  const [categoryIds, brandIds] = await Promise.all([
    resolveRefs(categoryRepository, query.category),
    resolveRefs(brandRepository, query.brand),
  ]);
  if (categoryIds.length) filter.category = { $in: categoryIds };
  if (brandIds.length) filter.brand = { $in: brandIds };

  const multi = (field, value) => {
    const vals = asArray(value).filter(Boolean);
    if (vals.length) filter[field] = { $in: vals };
  };
  // A gender-specific storefront view should also include products designed
  // for everyone. This keeps the Men and Women navigation useful without
  // making the customer choose a separate Unisex filter.
  const requestedGenders = asArray(query.gender).filter(Boolean);
  if (requestedGenders.length) {
    const genders = new Set(requestedGenders);
    if (genders.has('men') || genders.has('women')) genders.add('unisex');
    const selectedGenders = [...genders];
    // Legacy products store a single `gender`; newly edited products may have
    // several values in `genders`. Query both so no catalogue items disappear.
    filter.$or = [
      { gender: { $in: selectedGenders } },
      { genders: { $in: selectedGenders } },
    ];
  }
  multi('frameShape', query.frameShape);
  multi('frameType', query.frameType);
  multi('frameMaterial', query.frameMaterial);
  multi('lensType', query.lensType);
  multi('frameSize', query.frameSize);
  multi('rimType', query.rimType);

  if (query.faceShape) filter.suitableFaceShapes = query.faceShape;
  if (query.color) filter['variants.color'] = new RegExp(query.color, 'i');

  if (query.minPrice != null || query.maxPrice != null) {
    filter.price = {};
    if (query.minPrice != null) filter.price.$gte = query.minPrice;
    if (query.maxPrice != null) filter.price.$lte = query.maxPrice;
  }
  if (query.minRating != null) filter.rating = { $gte: query.minRating };

  ['blueLightFilter', 'polarized', 'uvProtection'].forEach((f) => {
    if (query[f] === true) filter[f] = true;
  });
  if (query.inStock === true) filter.stock = { $gt: 0 };
  if (query.onOffer === true) filter.$expr = { $lt: ['$price', '$mrp'] };
  if (query.tags) multi('tags', query.tags);

  return filter;
}

export const productService = {
  async list(query) {
    const { page, limit, skip } = getPagination(query, { defaultLimit: 12, maxLimit: 60 });
    const filter = await buildFilter(query);

    const sortKey = query.sort || 'random';
    if (sortKey === 'random') {
      const docs = await productRepository.model.find(filter).select('_id').lean();
      const total = docs.length;
      const orderedIds = orderIdsRandomly(
        docs.map((doc) => doc._id),
        query.seed
      );
      const pageIds = orderedIds.slice(skip, skip + limit);
      if (!pageIds.length) {
        return { data: [], meta: buildMeta({ page, limit, total }) };
      }
      const pageDocs = await productRepository.model
        .find({ _id: { $in: pageIds } })
        .populate('category', 'name slug')
        .populate('brand', 'name slug logo')
        .lean();
      const data = reorderByIds(pageDocs, pageIds);
      return { data: data.map(serializeImages), meta: buildMeta({ page, limit, total }) };
    }

    const resolvedSortKey = sortKey === 'relevance' && !query.search ? 'popular' : sortKey;
    const sort = SORT_MAP[resolvedSortKey] || SORT_MAP.newest;
    const projection = resolvedSortKey === 'relevance' && query.search ? { score: { $meta: 'textScore' } } : undefined;
    const q = productRepository.model
      .find(filter, projection)
      .populate('category', 'name slug')
      .populate('brand', 'name slug logo')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean();

    const [data, total] = await Promise.all([q.exec(), productRepository.count(filter)]);
    return { data: data.map(serializeImages), meta: buildMeta({ page, limit, total }) };
  },

  async getBySlug(slug) {
    const product = await productRepository.findBySlug(slug).lean();
    if (!product) throw ApiError.notFound('Product not found');
    return serializeImages(product);
  },

  async getById(id) {
    const product = await productRepository.findById(id).lean();
    if (!product) throw ApiError.notFound('Product not found');
    return product;
  },

  /** Related products: same category, excluding the current product. */
  async related(slug, limit = 8) {
    const product = await productRepository.findBySlug(slug).lean();
    if (!product) throw ApiError.notFound('Product not found');
    const data = await productRepository.find(
      { _id: { $ne: product._id }, category: product.category, isActive: true },
      { sort: { soldCount: -1 }, limit, populate: 'brand', lean: true }
    );
    return data.map(serializeImages);
  },

  /**
   * Facet counts for the filter sidebar, scoped to the current filter (minus the
   * facet being counted would be ideal; here we scope to category for relevance).
   */
  async facets(query) {
    const base = await buildFilter({ ...query, gender: undefined, frameShape: undefined });
    const [byShape, byMaterial, byType, byGender, priceRange, brands] = await Promise.all([
      productRepository.aggregate([{ $match: base }, { $group: { _id: '$frameShape', count: { $sum: 1 } } }]),
      productRepository.aggregate([{ $match: base }, { $group: { _id: '$frameMaterial', count: { $sum: 1 } } }]),
      productRepository.aggregate([{ $match: base }, { $group: { _id: '$frameType', count: { $sum: 1 } } }]),
      productRepository.aggregate([{ $match: base }, { $group: { _id: '$gender', count: { $sum: 1 } } }]),
      productRepository.aggregate([
        { $match: base },
        { $group: { _id: null, min: { $min: '$price' }, max: { $max: '$price' } } },
      ]),
      productRepository.aggregate([
        { $match: base },
        { $group: { _id: '$brand', count: { $sum: 1 } } },
        { $lookup: { from: 'brands', localField: '_id', foreignField: '_id', as: 'brand' } },
        { $unwind: '$brand' },
        { $project: { count: 1, name: '$brand.name', slug: '$brand.slug' } },
        { $sort: { count: -1 } },
      ]),
    ]);

    const clean = (arr) => arr.filter((x) => x._id).map((x) => ({ value: x._id, count: x.count }));
    return {
      frameShape: clean(byShape),
      frameMaterial: clean(byMaterial),
      frameType: clean(byType),
      gender: clean(byGender),
      brands: brands.map((b) => ({ value: b.slug, label: b.name, count: b.count })),
      price: priceRange[0] ? { min: priceRange[0].min, max: priceRange[0].max } : { min: 0, max: 10000 },
    };
  },

  /** Curated home-page collections in one call, randomized per visit seed. */
  async collections(query = {}) {
    const common = { isActive: true };
    const seed = query.seed || randomUUID();
    // The storefront carousel only needs card-level fields. Keeping product
    // descriptions, specification arrays and unused gallery metadata out of
    // this response makes the first homepage request substantially smaller.
    const cardFields = [
      'name',
      'slug',
      'price',
      'mrp',
      'discountPercent',
      'brand',
      'images',
      'variants._id',
      'variants.color',
      'stock',
      'rating',
      'numReviews',
      'soldCount',
      'isBestSeller',
      'isTrending',
      'isNewArrival',
    ].join(' ');
    const pick = async (sectionKey, extra) => {
      const eligible = await productRepository.model
        .find({ ...common, ...extra })
        .select('_id')
        .lean();
      if (!eligible.length) return [];
      const selectedIds = orderIdsRandomly(
        eligible.map((doc) => doc._id),
        `${seed}:${sectionKey}`
      ).slice(0, 12);
      const docs = await productRepository.model
        .find({ _id: { $in: selectedIds } })
        .select(cardFields)
        .populate({ path: 'brand', select: 'name slug' })
        .lean();
      return reorderByIds(docs, selectedIds);
    };
    const [bestSellers, trending, newArrivals] = await Promise.all([
      pick('bestSellers', { isBestSeller: true }),
      pick('trending', { isTrending: true }),
      pick('newArrivals', { isNewArrival: true }),
    ]);
    return {
      bestSellers: bestSellers.map(serializeImages),
      trending: trending.map(serializeImages),
      newArrivals: newArrivals.map(serializeImages),
    };
  },

  /** Instant-search suggestions (lightweight). */
  async suggest(term, limit = 6) {
    if (!term || term.trim().length < 2) return { products: [], brands: [], categories: [] };
    const rx = new RegExp(term.trim(), 'i');
    const [products, brands, categories] = await Promise.all([
      productRepository.find(
        { isActive: true, $or: [{ name: rx }, { tags: rx }, { sku: rx }] },
        { select: 'name slug images price', limit, lean: true }
      ),
      brandRepository.find({ name: rx }, { select: 'name slug', limit: 4, lean: true }),
      categoryRepository.find({ name: rx }, { select: 'name slug', limit: 4, lean: true }),
    ]);
    return { products: products.map(serializeImages), brands, categories };
  },

  // ── Admin CRUD ─────────────────────────────────────────────────────────────
  async create(data) {
    if (data.mrp < data.price) throw ApiError.badRequest('MRP cannot be less than price');
    if (data.genders?.length) data.gender = data.genders[0];
    if (Array.isArray(data.availableLensPackages)) {
      data.availableLensPackages = [...new Set(data.availableLensPackages)];
    }
    const product = await productRepository.create(data);
    return serializeImages(product.toObject());
  },

  async update(id, data) {
    const product = await productRepository.findById(id);
    if (!product) throw ApiError.notFound('Product not found');
    if (data.images) data.images = restoreImageReferences(product, data.images);
    if (data.variants) data.variants = restoreVariantImageReferences(product, data.variants);
    if (data.genders?.length) data.gender = data.genders[0];
    if (Array.isArray(data.availableLensPackages)) {
      data.availableLensPackages = [...new Set(data.availableLensPackages)];
    }
    Object.assign(product, data);
    if (product.mrp < product.price) throw ApiError.badRequest('MRP cannot be less than price');
    await product.save(); // triggers slug + discountPercent hooks + validation
    return serializeImages(product.toObject());
  },

  async remove(id) {
    const product = await productRepository.deleteById(id);
    if (!product) throw ApiError.notFound('Product not found');
    return { id };
  },

  /** Admin listing including inactive products. */
  async adminList(query = {}) {
    const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 100 });
    const filter = {};

    const [categoryIds, brandIds] = await Promise.all([
      query.category ? resolveRefs(categoryRepository, query.category) : Promise.resolve(null),
      query.brand ? resolveRefs(brandRepository, query.brand) : Promise.resolve(null),
    ]);
    if (categoryIds !== null) {
      if (!categoryIds.length) return { data: [], meta: buildMeta({ page, limit, total: 0 }) };
      filter.category = { $in: categoryIds };
    }
    if (brandIds !== null) {
      if (!brandIds.length) return { data: [], meta: buildMeta({ page, limit, total: 0 }) };
      filter.brand = { $in: brandIds };
    }

    if (query.contactLensKind) filter['contactLens.kind'] = query.contactLensKind;
    if (query.isActive === 'true') filter.isActive = true;
    else if (query.isActive === 'false') filter.isActive = false;

    if (query.stockStatus === 'in_stock') {
      filter.stock = { $gt: 0 };
    } else if (query.stockStatus === 'out_of_stock') {
      filter.stock = { $lte: 0 };
    } else if (query.stockStatus === 'low_stock') {
      filter.$expr = { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$lowStockThreshold'] }] };
    } else if (query.lowStock === 'true') {
      filter.$expr = { $lte: ['$stock', '$lowStockThreshold'] };
    }

    const rx = buildSearchRegex(query.search);
    if (rx) {
      const [matchingBrands, matchingCategories] = await Promise.all([
        brandRepository.find({ name: rx }, { select: '_id', lean: true }),
        categoryRepository.find({ name: rx }, { select: '_id', lean: true }),
      ]);
      const orClauses = [{ name: rx }, { sku: rx }, { 'contactLens.kind': rx }];
      if (matchingBrands.length) {
        orClauses.push({ brand: { $in: matchingBrands.map((b) => b._id) } });
      }
      if (matchingCategories.length) {
        orClauses.push({ category: { $in: matchingCategories.map((c) => c._id) } });
      }
      filter.$or = orClauses;
    }

    const { data, total } = await productRepository.paginate(filter, {
      sort: { createdAt: -1 },
      skip,
      limit,
      populate: [
        { path: 'category', select: 'name slug' },
        { path: 'brand', select: 'name' },
      ],
    });
    return { data: data.map(serializeImages), meta: buildMeta({ page, limit, total }) };
  },

  /**
   * Persist product-type assignments for a lens package and sync any eligible
   * products in the selected types that use custom `availableLensPackages` lists.
   * Falls back to legacy frame-only sync when `productTypes` is omitted.
   */
  async enableLensPackage(packageId, productTypes) {
    if (!Array.isArray(productTypes)) {
      return this.enableLensPackageOnAllFrames(packageId);
    }

    const nextTypes = [
      ...new Set(productTypes.filter((type) => LENS_PACKAGE_PRODUCT_TYPES.includes(type))),
    ];
    let settings = await settingsRepository.findOne({ key: 'global' });
    if (!settings) settings = await settingsRepository.create({ key: 'global' });

    const packages = settings.frameLensConfiguration?.packages || [];
    const packIndex = packages.findIndex((item) => item.id === packageId);
    if (packIndex < 0) {
      throw ApiError.notFound('Lens package not found');
    }

    const previousProductTypes = getPackageEnabledProductTypes(packages[packIndex]);
    packages[packIndex].enabledProductTypes = nextTypes;
    settings.markModified('frameLensConfiguration');
    await settings.save();

    let eligibleCount = 0;
    let targetedCount = 0;
    let updatedCount = 0;

    if (nextTypes.length > 0) {
      const categories = await categoryRepository.find(
        { slug: { $in: nextTypes } },
        { select: '_id slug', lean: true }
      );
      const categoryBySlug = new Map(categories.map((cat) => [cat.slug, cat._id]));

      for (const type of nextTypes) {
        const categoryId = categoryBySlug.get(type);
        if (!categoryId) continue;

        const eligibleFilter =
          type === 'contact-lenses'
            ? {
                category: categoryId,
                $or: [
                  { 'contactLens.kind': { $in: ['clear', 'color'] } },
                  { contactLens: { $exists: false } },
                  { 'contactLens.kind': { $exists: false } },
                ],
              }
            : {
                category: categoryId,
                'contactLens.kind': { $nin: ['clear', 'color', 'solution', 'accessory'] },
              };

        eligibleCount += await productRepository.count(eligibleFilter);

        const customListFilter = {
          ...eligibleFilter,
          'availableLensPackages.0': { $exists: true },
          availableLensPackages: { $ne: packageId },
          $expr: { $lt: [{ $size: '$availableLensPackages' }, 24] },
        };
        const result = await productRepository.updateMany(customListFilter, {
          $addToSet: { availableLensPackages: packageId },
        });
        targetedCount += result.matchedCount || 0;
        updatedCount += result.modifiedCount || 0;
      }
    }

    return {
      packageId,
      enabledProductTypes: nextTypes,
      previousProductTypes,
      eligibleCount,
      targetedCount,
      updatedCount,
    };
  },

  /** Add a lens package ID to every non-contact-lens frame that uses a custom list. */
  async enableLensPackageOnAllFrames(packageId) {
    const contactCategory = await categoryRepository.findOne(
      { slug: 'contact-lenses' },
      { select: '_id' }
    ).lean();
    const filter = {
      'contactLens.kind': { $nin: ['clear', 'color', 'solution', 'accessory'] },
      'availableLensPackages.0': { $exists: true },
      availableLensPackages: { $ne: packageId },
      $expr: { $lt: [{ $size: '$availableLensPackages' }, 24] },
    };
    if (contactCategory?._id) {
      filter.category = { $ne: contactCategory._id };
    }
    const result = await productRepository.updateMany(filter, {
      $addToSet: { availableLensPackages: packageId },
    });
    return {
      targetedCount: result.matchedCount || 0,
      updatedCount: result.modifiedCount || 0,
    };
  },

  /** Return an uploaded inline image as image bytes, outside the catalog JSON. */
  async getImage(token, index) {
    const reference = parseProductImageToken(token);
    if (!reference || !Number.isInteger(index) || index < 0) {
      throw ApiError.notFound('Product image not found');
    }
    const product = await productRepository.model
      .findOne({ _id: reference.productId, isActive: true })
      .select('images')
      .lean();
    const image = product?.images?.[index];
    const match = typeof image === 'string' ? image.match(inlineImagePattern) : null;
    if (!match || (reference.version && reference.version !== imageVersion(image))) {
      throw ApiError.notFound('Product image not found');
    }
    return { contentType: match[1], buffer: Buffer.from(match[2], 'base64') };
  },

  /** Return an uploaded inline image belonging to a particular colour variant. */
  async getVariantImage(token, variantIndex, imageIndex) {
    const reference = parseProductImageToken(token);
    if (!reference || !Number.isInteger(variantIndex) || variantIndex < 0 || !Number.isInteger(imageIndex) || imageIndex < 0) {
      throw ApiError.notFound('Colour image not found');
    }
    const product = await productRepository.model
      .findOne({ _id: reference.productId, isActive: true })
      .select('variants.images')
      .lean();
    const image = product?.variants?.[variantIndex]?.images?.[imageIndex];
    const match = typeof image === 'string' ? image.match(inlineImagePattern) : null;
    if (!match || (reference.version && reference.version !== imageVersion(image))) {
      throw ApiError.notFound('Colour image not found');
    }
    return { contentType: match[1], buffer: Buffer.from(match[2], 'base64') };
  },
};

export default productService;
