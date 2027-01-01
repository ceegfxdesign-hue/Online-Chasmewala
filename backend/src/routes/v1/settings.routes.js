import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/ApiResponse.js';
import { settingsService } from '../../services/settings.service.js';
import { DEFAULT_ANNOUNCEMENT_ITEMS, DEFAULT_NAVIGATION_MENUS } from '../../models/Settings.js';

const router = Router();

/** Public storefront settings that do not contain account or operational data. */
router.get(
  '/announcements',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=900');
    const announcementItems = settings.announcementItems?.length
      ? settings.announcementItems
      : DEFAULT_ANNOUNCEMENT_ITEMS;
    return sendSuccess(res, { data: announcementItems });
  })
);

router.get(
  '/home-category-images',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=900');
    return sendSuccess(res, { data: settings.homeCategoryImages || {} });
  })
);

router.get(
  '/trust-benefits',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=900');
    return sendSuccess(res, { data: settings.trustBenefits });
  })
);

router.get(
  '/navigation-menus',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=900');
    const navigationMenus = settings.navigationMenus?.length
      ? settings.navigationMenus
      : DEFAULT_NAVIGATION_MENUS;
    return sendSuccess(res, { data: navigationMenus });
  })
);

router.get(
  '/shipping',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');
    return sendSuccess(res, {
      data: {
        freeShippingThreshold: settings.freeShippingThreshold ?? 1800,
        standardShippingFee: settings.standardShippingFee ?? 79,
        expressShippingFee: settings.expressShippingFee ?? 179,
        taxPercent: settings.taxPercent ?? 0,
      },
    });
  })
);

router.get(
  '/frame-lenses',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'no-store');
    const config = settings.toObject().frameLensConfiguration;
    config.powerTypes = config.powerTypes.filter((mode) => mode.isActive !== false);
    const activeIds = new Set(config.powerTypes.map((mode) => mode.id));
    config.prescriptionFields = config.prescriptionFields.filter(
      (field) => field.isActive !== false &&
        (!field.powerTypes?.length || field.powerTypes.some((id) => activeIds.has(id)))
    );
    for (const field of config.prescriptionFields) {
      field.required = field.key === 'sph';
      field.powerTypes = field.powerTypes.filter((id) => activeIds.has(id));
      if (field.ranges) {
        // An inactive package override still blocks shared prices. Resolve shared
        // bands before hiding inactive rows so the drawer agrees with the quote.
        const overrides = new Map();
        for (const r of field.ranges) {
          if (!r.packageId) continue;
          if (!overrides.has(r.powerType)) overrides.set(r.powerType, new Set());
          overrides.get(r.powerType).add(r.packageId);
        }
        field.ranges = field.ranges.flatMap((r) => {
          if (r.isActive === false || !activeIds.has(r.powerType)) return [];
          const scoped = overrides.get(r.powerType);
          if (r.packageId || !scoped) return [r];
          return config.packages
            .filter((p) => !scoped.has(p.id) && p.isActive !== false &&
              (!p.powerTypes.length || p.powerTypes.includes(r.powerType)))
            .map((p) => ({ ...r, packageId: p.id }));
        });
      }
    }
    return sendSuccess(res, { data: config });
  })
);

router.get(
  '/footer',
  asyncHandler(async (_req, res) => {
    const settings = await settingsService.get();
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=900');
    return sendSuccess(res, {
      data: {
        storeName: settings.storeName,
        supportEmail: settings.supportEmail,
        supportPhone: settings.supportPhone,
        storeAddress: settings.storeAddress,
        businessHoursTitle: settings.businessHoursTitle,
        businessHoursText: settings.businessHoursText,
        whatsappNumber: settings.whatsappNumber,
      },
    });
  })
);

export default router;
