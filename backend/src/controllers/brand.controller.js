import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess, sendCreated } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { MESSAGES, ROLES } from '../constants/index.js';
import { brandService } from '../services/brand.service.js';

export const brandController = {
  list: asyncHandler(async (req, res) => {
    const wantsAdminScope =
      req.query.includeInactive === 'true' || req.query.isActive !== undefined;
    if (wantsAdminScope) {
      if (!req.user) throw ApiError.unauthorized(MESSAGES.UNAUTHORIZED);
      if (req.user.role !== ROLES.ADMIN) throw ApiError.forbidden(MESSAGES.FORBIDDEN);
      res.set('Cache-Control', 'no-store');
    } else {
      res.set('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=900');
    }
    const data = await brandService.list({
      featured: req.query.featured === 'true',
      includeInactive: wantsAdminScope,
      search: req.query.search,
      isActive: req.query.isActive,
    });
    return sendSuccess(res, { data });
  }),

  getBySlug: asyncHandler(async (req, res) => {
    const data = await brandService.getBySlug(req.params.slug);
    return sendSuccess(res, { data });
  }),

  create: asyncHandler(async (req, res) => {
    const data = await brandService.create(req.body);
    return sendCreated(res, { message: 'Brand created', data });
  }),

  update: asyncHandler(async (req, res) => {
    const data = await brandService.update(req.params.id, req.body);
    return sendSuccess(res, { message: 'Brand updated', data });
  }),

  remove: asyncHandler(async (req, res) => {
    const data = await brandService.remove(req.params.id);
    return sendSuccess(res, { message: 'Brand deleted', data });
  }),
};

export default brandController;
