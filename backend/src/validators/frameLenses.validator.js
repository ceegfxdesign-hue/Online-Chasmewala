import { z } from 'zod';
import { LENS_PACKAGE_PRODUCT_TYPES } from '../constants/frameLenses.js';
import { validateFields } from '../services/frameLensPricing.js';
const id = z
  .string()
  .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers, and hyphens only (e.g. blu-thin)')
  .max(60);
const text = z.string().trim().max(180);
const url = z
  .string()
  .max(1000)
  .refine(
    (v) => !v || /^https?:\/\//.test(v) || /^\/(?!\/)/.test(v),
    'Use an http(s) URL or local path'
  );
export const frameLensSchema = z
  .object({
    powerTypes: z
      .array(
        z.object({
          id,
          label: text.min(1),
          subtitle: text.optional(),
          price: z.number().min(0),
          badge: text.optional(),
          badgeColor: z.enum(['brand', 'navy', 'success', 'error', 'warning', 'accent']).optional(),
          icon: z.enum(['Eye', 'Monitor', 'Layers', 'Square', 'Sun', 'Shield']).optional(),
          iconBgColor: z.enum(['brand', 'purple', 'blue', 'grey', 'navy']).optional(),
          requiresPrescription: z.boolean(),
          autoAdvance: z.boolean().optional(),
          isActive: z.boolean(),
          order: z.number().int().optional(),
        })
      )
      .min(1)
      .max(12),
    packageCategories: z
      .array(z.object({ id, label: text.min(1), order: z.number().int(), isActive: z.boolean() }))
      .max(24)
      .optional(),
    packages: z
      .array(
        z.object({
          id,
          name: text.min(1),
          description: z.string().trim().max(2000).optional(),
          price: z.number().min(0),
          features: z.array(text.min(1)).max(20).optional(),
          ribbonText: text.optional(),
          ribbonColor: z.enum(['blue', 'red', 'green', 'none']).or(z.literal('')).optional(),
          warranty: text.optional(),
          mrp: z.number().min(0).optional(),
          couponText: text.optional(),
          featureIcons: z.array(z.string().trim().min(1).max(12)).max(20).optional(),
          videoUrl: url.optional(),
          detailImageUrl: url.optional(),
          comparisonImageUrl: url.optional(),
          detailFeatures: z
            .array(
              z.object({
                title: text.min(1),
                description: z.string().max(1000).optional(),
                imageUrl: url.optional(),
              })
            )
            .max(12)
            .optional(),
          badge: text.optional(),
          categories: z.array(id).max(24).optional(),
          powerTypes: z.array(id).max(12),
          enabledProductTypes: z
            .array(z.enum(LENS_PACKAGE_PRODUCT_TYPES))
            .max(LENS_PACKAGE_PRODUCT_TYPES.length)
            .optional(),
          imageUrl: url.optional(),
          isRecommended: z.boolean().optional(),
          isActive: z.boolean(),
          order: z.number().int().optional(),
        })
      )
      .max(24),
    prescriptionFields: z
      .array(
        z.object({
          key: id,
          order: z.number().int().optional(),
          ranges: z
            .array(
              z
                .object({
                  powerType: id,
                  packageId: id.optional(),
                  min: z.number().finite(),
                  max: z.number().finite(),
                  price: z.number().finite().nonnegative(),
                  isActive: z.boolean().default(true),
                })
                .strict()
            )
            .optional(),
          label: text.min(1),
          min: z.number().min(-200).max(200),
          max: z.number().min(-200).max(200),
          step: z.number().min(0.01).max(200),
          scope: z.enum(['per-eye', 'shared']),
          required: z.boolean(),
          isActive: z.boolean(),
          powerTypes: z.array(id),
          fieldType: z.enum(['dropdown', 'number', 'text']).optional(),
          placeholder: text.optional(),
          helpText: text.optional(),
        })
      )
      .max(24),
    generalSettings: z
      .object({
        uiText: z.record(z.string().max(60), text).optional(),
        drawerTitle: text.min(1),
        stepLabels: z.array(text.min(1)).length(3),
        learnMoreUrl: url,
        showRunningTotal: z.boolean(),
        ctaText: text.min(1),
        noPrescriptionMessage: text.min(1),
        autoAdvance: z.boolean(),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (message) => ctx.addIssue({ code: 'custom', message });
    for (const group of ['powerTypes', 'packages', 'packageCategories']) {
      const ids = (v[group] || []).map((x) => x.id || x.key);
      if (new Set(ids).size !== ids.length) issue('IDs must be unique within ' + group);
    }
    const modes = new Set(v.powerTypes.map((x) => x.id)),
      cats = new Set((v.packageCategories || []).map((x) => x.id));
    for (const item of [...v.packages, ...v.prescriptionFields])
      if (item.powerTypes.some((x) => !modes.has(x))) issue('Unknown compatible power type');
    for (const item of v.packages)
      if (item.categories?.some((x) => !cats.has(x))) issue('Unknown package category');
    validateFields(v, issue);
    for (const field of v.prescriptionFields) field.required = field.key === 'sph';
  });
