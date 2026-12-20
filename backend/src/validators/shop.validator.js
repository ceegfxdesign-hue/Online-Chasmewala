import { z } from 'zod';
import { PAYMENT_METHOD } from '../constants/index.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

const prescriptionValues = z
  .record(z.string().regex(/^[a-zA-Z0-9:_-]{1,72}$/), z.string().max(180))
  .refine((values) => Object.keys(values).length <= 48, 'Too many prescription values');
const prescriptionEyeValues = z
  .record(z.string().max(60), z.string().max(180))
  .refine((values) => Object.keys(values).length <= 24, 'Too many eye prescription values');

const manualPrescription = z.object({
  method: z.literal('manual'),
  values: prescriptionValues.optional(),
  rightEye: prescriptionEyeValues.optional(),
  leftEye: prescriptionEyeValues.optional(),
  pd: z.string().max(24).optional(),
});

const uploadPrescription = z.object({
  method: z.literal('upload'),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .transform((name) => name.replace(/[\\/\r\n\0]/g, '_')),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']).optional(),
  fileData: z.string().max(2_800_000).optional(),
});

const prescription = z
  .discriminatedUnion('method', [
    manualPrescription,
    uploadPrescription,
    z.object({ method: z.literal('later') }),
  ])
  .superRefine((value, ctx) => {
    if (value.method !== 'upload') return;
    if (!value.fileData && !value.mimeType) return; // Contact-lens flow currently stores filename only.
    if (!value.fileData || !value.mimeType) {
      ctx.addIssue({ code: 'custom', message: 'Prescription file data and MIME type must be supplied together' });
      return;
    }

    const match = /^data:([\w.+-]+\/[\w.+-]+);base64,([a-zA-Z0-9+/]*={0,2})$/.exec(value.fileData);
    if (!match || match[1] !== value.mimeType) {
      ctx.addIssue({ code: 'custom', message: 'Invalid prescription file data' });
      return;
    }
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
      ctx.addIssue({ code: 'custom', message: 'Prescription files must be no larger than 2 MB' });
      return;
    }
    const validContent = {
      'image/jpeg': bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
      'image/png': bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      'image/webp': bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
      'image/gif': ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6)),
      'application/pdf': bytes.toString('ascii', 0, 5) === '%PDF-',
    }[value.mimeType];
    if (!validContent) ctx.addIssue({ code: 'custom', message: 'Prescription file content does not match its type' });
  })
  .optional();

const lensOption = z
  .object({
    type: z.string(),
    baseType: z.string().optional(),
    subtitle: z.string().optional(),
    packageId: z.string().optional(),
    label: z.string().optional(),
    price: z.number().min(0).optional(),
  })
  .optional();

export const lensQuoteBody = z.object({
  baseType:z.string().regex(/^[a-z0-9-]{1,60}$/),
  packageId:z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
  prescription:z.union([manualPrescription,z.object({method:z.enum(['upload','later'])})]).optional()
}).strict();

export const addCartItemSchema = {
  body: z.object({
    productId: objectId,
    variantId: objectId.optional(),
    color: z.string().optional(),
    quantity: z.number().int().min(1).max(20).default(1),
    lensOption,
    prescription,
  }),
};

export const updateCartItemSchema = {
  params: z.object({ itemId: objectId }),
  body: z.object({ quantity: z.number().int().min(0).max(20) }),
};

export const itemIdParamSchema = { params: z.object({ itemId: objectId }) };

export const mergeCartSchema = {
  body: z.object({
    items: z
      .array(
        z.object({
          productId: objectId,
          variantId: objectId.optional(),
          color: z.string().optional(),
          quantity: z.number().int().min(1).optional(),
          lensOption,
          prescription,
        })
      )
      .default([]),
  }),
};

export const productIdParamSchema = { params: z.object({ productId: objectId }) };

export const toggleWishlistSchema = { body: z.object({ productId: objectId }) };
export const mergeWishlistSchema = { body: z.object({ productIds: z.array(objectId).default([]) }) };

export const validateCouponSchema = {
  body: z.object({ code: z.string().trim().min(1), subtotal: z.number().min(0) }),
};

const address = z.object({
  fullName: z.string().min(2),
  phone: z.string().min(7),
  line1: z.string().min(3),
  line2: z.string().optional(),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  country: z.string().optional(),
});

export const quoteSchema = {
  body: z.object({
    quoteId:z.string().length(64).optional(),
    couponCode: z.string().optional(),
    deliveryMethod: z.enum(['standard', 'express']).default('standard'),
  }),
};

export const createOrderSchema = {
  body: z.object({
    quoteId:z.string().length(64).optional(),
    shippingAddress: address,
    deliveryMethod: z.enum(['standard', 'express']).default('standard'),
    couponCode: z.string().optional(),
    paymentMethod: z.enum(Object.values(PAYMENT_METHOD)),
    paymentToken: z.string().max(4096).optional(),
  }),
};

export const orderNumberParamSchema = { params: z.object({ orderNumber: z.string().min(3) }) };
export const cancelOrderSchema = {
  params: z.object({ orderNumber: z.string().min(3) }),
  body: z.object({ reason: z.string().optional() }),
};
