import { frameLensSchema } from './frameLenses.validator.js';
import { z } from 'zod';
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  RETURN_STATUS,
  REVIEW_STATUS,
  COUPON_TYPE,
  ROLES,
} from '../constants/index.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
export const idParam = { params: z.object({ id: objectId }) };

const optionalEmpty = (schema) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    schema.optional()
  );

const optionalDate = optionalEmpty(
  z.string().trim().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date')
);

const optionalBoolStr = optionalEmpty(z.enum(['true', 'false']));

const baseAdminListQuery = {
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: optionalEmpty(z.string().trim().max(100)),
};

export const listAdminOrdersSchema = {
  query: z.object({
    ...baseAdminListQuery,
    status: optionalEmpty(z.enum(Object.values(ORDER_STATUS))),
    paymentStatus: optionalEmpty(z.enum(Object.values(PAYMENT_STATUS))),
    from: optionalDate,
    to: optionalDate,
  }),
};

export const listAdminReturnsSchema = {
  query: z.object({
    ...baseAdminListQuery,
    status: optionalEmpty(z.enum(Object.values(RETURN_STATUS))),
    from: optionalDate,
    to: optionalDate,
  }),
};

export const listAdminUsersSchema = {
  query: z.object({
    ...baseAdminListQuery,
    role: optionalEmpty(z.enum(Object.values(ROLES))),
    isActive: optionalBoolStr,
  }),
};

export const listAdminBrandsSchema = {
  query: z.object({
    ...baseAdminListQuery,
    isActive: optionalBoolStr,
  }),
};

export const updateOrderStatusSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    status: z.enum(Object.values(ORDER_STATUS)),
    note: z.string().optional(),
    tracking: z.object({
      courier: z.string().trim().max(100),
      url: z.string().url().max(2000).refine((v) => /^https?:\/\//i.test(v), 'Use an HTTP or HTTPS tracking URL'),
    }).optional(),
  }),
};

export const updateReturnStatusSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    status: z.enum(Object.values(RETURN_STATUS)),
    note: z.string().optional(),
  }),
};

export const moderateReviewSchema = {
  params: z.object({ id: objectId }),
  body: z.object({ status: z.enum(Object.values(REVIEW_STATUS)) }),
};

export const createCouponSchema = {
  body: z.object({
    code: z.string().trim().min(3).max(20),
    description: z.string().trim().optional(),
    type: z.enum(Object.values(COUPON_TYPE)),
    value: z.number().positive(),
    maxDiscount: z.number().positive().optional(),
    minOrderValue: z.number().min(0).optional(),
    usageLimit: z.number().int().positive().optional(),
    perUserLimit: z.number().int().positive().optional(),
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date(),
    isActive: z.boolean().optional(),
  }),
};

export const updateCouponSchema = {
  params: z.object({ id: objectId }),
  body: createCouponSchema.body.partial(),
};

export const createBannerSchema = {
  body: z.object({
    title: z.string().trim().max(120).optional(),
    subtitle: z.string().optional(),
    image: z.string().min(1),
    mobileImage: z.string().optional(),
    ctaLabel: z.string().trim().max(80).optional(),
    ctaLink: z.string().trim().max(500).optional(),
    placement: z.enum(['hero', 'secondary', 'strip', 'category']).optional(),
    theme: z.enum(['light', 'dark']).optional(),
    order: z.number().int().optional(),
    startsAt: z.coerce.date().nullable().optional(),
    expiresAt: z.coerce.date().nullable().optional(),
    isActive: z.boolean().optional(),
  }),
};

export const updateBannerSchema = {
  params: z.object({ id: objectId }),
  body: createBannerSchema.body.partial(),
};

export const setUserActiveSchema = {
  params: z.object({ id: objectId }),
  body: z.object({ isActive: z.boolean() }),
};

export const setUserRoleSchema = {
  params: z.object({ id: objectId }),
  body: z.object({ role: z.enum(Object.values(ROLES)) }),
};

export const updateSettingsSchema = {
  body: z.object({
    storeName: z.string().trim().min(1).optional(),
    supportEmail: z.string().email().optional(),
    supportPhone: z.string().trim().min(3).optional(),
    storeAddress: z.string().trim().min(3).max(300).optional(),
    businessHoursTitle: z.string().trim().min(2).max(80).optional(),
    businessHoursText: z.string().trim().min(2).max(300).optional(),
    whatsappNumber: z.string().trim().min(3).max(30).optional(),
    currency: z.string().trim().length(3).optional(),
    freeShippingThreshold: z.number().min(0).optional(),
    standardShippingFee: z.number().min(0).optional(),
    expressShippingFee: z.number().min(0).optional(),
    taxPercent: z.number().min(0).max(100).optional(),
    announcement: z.string().trim().max(300).optional(),
    announcementItems: z
      .array(
        z.object({
          text: z.string().trim().min(1).max(140),
          icon: z.enum(['truck', 'refresh', 'shield', 'star', 'zap', 'gift']),
        })
      )
      .min(1, 'At least one announcement item is required')
      .max(12, 'A maximum of 12 announcement items is allowed')
      .optional(),
    socialLinks: z
      .object({
        instagram: z.string().url().or(z.literal('')).optional(),
        facebook: z.string().url().or(z.literal('')).optional(),
        twitter: z.string().url().or(z.literal('')).optional(),
        youtube: z.string().url().or(z.literal('')).optional(),
      })
      .optional(),
    homeCategoryImages: z
      .object({
        eyeglasses: z.object({
          men: z.string().url().or(z.literal('')).optional(),
          women: z.string().url().or(z.literal('')).optional(),
          kids: z.string().url().or(z.literal('')).optional(),
        }).optional(),
        sunglasses: z.object({
          men: z.string().url().or(z.literal('')).optional(),
          women: z.string().url().or(z.literal('')).optional(),
          kids: z.string().url().or(z.literal('')).optional(),
        }).optional(),
        styles: z.object({
          wayfarer: z.string().url().or(z.literal('')).optional(),
          round: z.string().url().or(z.literal('')).optional(),
          rectangle: z.string().url().or(z.literal('')).optional(),
          catEye: z.string().url().or(z.literal('')).optional(),
        }).optional(),
      })
      .optional(),
    trustBenefits: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(80),
          subtitle: z.string().trim().min(1).max(160),
        })
      )
      .min(1, 'At least one trust benefit is required')
      .max(12, 'A maximum of 12 trust benefits is allowed')
      .optional(),
    navigationMenus: z
      .array(
        z.object({
          key: z.enum(['eyeglasses', 'sunglasses', 'contact-lenses']),
          label: z.string().trim().min(1).max(40),
          slug: z.string().trim().min(1).max(80),
          columns: z
            .array(
              z.object({
                title: z.string().trim().min(1).max(80),
                links: z
                  .array(
                    z.object({
                      label: z.string().trim().min(1).max(60),
                      to: z.string().trim().regex(/^\//, 'Link destination must start with /').max(300),
                    })
                  )
                  .min(1)
                  .max(12),
              })
            )
            .min(1)
            .max(4),
        })
      )
      .length(3, 'Exactly three navigation menus are required')
      .superRefine((menus, context) => {
        const keys = menus.map((menu) => menu.key);
        if (new Set(keys).size !== keys.length) {
          context.addIssue({ code: z.ZodIssueCode.custom, message: 'Navigation menu keys must be unique' });
        }
      })
      .optional(),
    frameLensConfiguration: frameLensSchema.optional(),
  }),
};
