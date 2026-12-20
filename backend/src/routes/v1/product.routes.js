import { Router } from 'express';
import { productController } from '../../controllers/product.controller.js';
import { reviewController } from '../../controllers/review.controller.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { protect, authorize } from '../../middlewares/auth.middleware.js';
import { ROLES } from '../../constants/index.js';
import {
  listProductsSchema,
  listAdminProductsSchema,
  collectionsSchema,
  slugParamSchema,
  createProductSchema,
  updateProductSchema,
  idParamSchema,
  enableLensPackageSchema,
} from '../../validators/product.validator.js';
import { createReviewSchema } from '../../validators/account.validator.js';

import { lensQuoteBody } from '../../validators/shop.validator.js';
const router = Router();
router.post('/:id/lens-quote',validate({...idParamSchema,body:lensQuoteBody}),productController.lensQuote);

// ── Public ────────────────────────────────────────────────────────────────
router.get('/', validate(listProductsSchema), productController.list);
router.get('/facets', validate(listProductsSchema), productController.facets);
router.get('/collections', validate(collectionsSchema), productController.collections);
router.get('/suggest', productController.suggest);
router.get('/media/:id/:index', productController.image);
router.get('/media/:id/variant/:variantIndex/:imageIndex', productController.variantImage);

// ── Admin (place before /:slug to avoid capture) ────────────────────────────
router.get('/admin', protect, authorize(ROLES.ADMIN), validate(listAdminProductsSchema), productController.adminList);
router.post(
  '/admin/enable-lens-package',
  protect,
  authorize(ROLES.ADMIN),
  validate(enableLensPackageSchema),
  productController.enableLensPackage
);
router.post(
  '/',
  protect,
  authorize(ROLES.ADMIN),
  validate(createProductSchema),
  productController.create
);
router.patch(
  '/:id',
  protect,
  authorize(ROLES.ADMIN),
  validate(updateProductSchema),
  productController.update
);
router.delete(
  '/:id',
  protect,
  authorize(ROLES.ADMIN),
  validate(idParamSchema),
  productController.remove
);

// ── Public by slug ──────────────────────────────────────────────────────────
router.get('/:slug/related', validate(slugParamSchema), productController.related);
router.get('/:slug/reviews', validate(slugParamSchema), reviewController.listByProduct);
router.get('/:slug/reviews/summary', validate(slugParamSchema), reviewController.summary);
router.post('/:slug/reviews', protect, validate(createReviewSchema), reviewController.create);
router.post('/reviews/:id/like', protect, reviewController.toggleLike);
router.get('/:slug', validate(slugParamSchema), productController.getBySlug);

export default router;
