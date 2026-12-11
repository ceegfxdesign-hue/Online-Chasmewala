import { brandRepository, productRepository } from '../repositories/index.js';
import { ApiError } from '../utils/ApiError.js';
import { getPagination, buildMeta } from '../utils/pagination.js';
import { buildSearchRegex } from '../utils/adminQuery.js';

export const brandService = {
  async list({ includeInactive = false, featured } = {}) {
    const filter = includeInactive ? {} : { isActive: true };
    if (featured) filter.isFeatured = true;
    return brandRepository.find(filter, { sort: { order: 1, name: 1 }, lean: true });
  },

  async adminList(query = {}) {
    const { page, limit, skip } = getPagination(query, { defaultLimit: 20, maxLimit: 100 });
    const filter = {};
    const rx = buildSearchRegex(query.search);
    if (rx) filter.name = rx;
    if (query.isActive === 'true') filter.isActive = true;
    else if (query.isActive === 'false') filter.isActive = false;
    const { data, total } = await brandRepository.paginate(filter, {
      sort: { order: 1, name: 1 },
      skip,
      limit,
    });
    return { data, meta: buildMeta({ page, limit, total }) };
  },

  async getBySlug(slug) {
    const brand = await brandRepository.findBySlug(slug).lean();
    if (!brand) throw ApiError.notFound('Brand not found');
    return brand;
  },

  async create(data) {
    return brandRepository.create(data);
  },

  async update(id, data) {
    const brand = await brandRepository.findById(id);
    if (!brand) throw ApiError.notFound('Brand not found');
    Object.assign(brand, data);
    await brand.save();
    return brand;
  },

  async remove(id) {
    const inUse = await productRepository.exists({ brand: id });
    if (inUse) throw ApiError.badRequest('Cannot delete a brand that still has products');
    const brand = await brandRepository.deleteById(id);
    if (!brand) throw ApiError.notFound('Brand not found');
    return { id };
  },
};

export default brandService;
