/**
 * Environment configuration with boot-time validation.
 *
 * The application refuses to start if the environment is misconfigured, so the
 * rest of the codebase can treat `env` as a fully-typed, always-valid object.
 */
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    API_PREFIX: z.string().startsWith('/').default('/api/v1'),

    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

    CLIENT_URL: z.string().min(1, 'CLIENT_URL is required'),

    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
    JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
    JWT_ACCESS_EXPIRES: z.string().default('15m'),
    JWT_REFRESH_EXPIRES: z.string().default('7d'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),

    RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60 * 1000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1500),

    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info'),

    UPLOAD_PROVIDER: z.enum(['mock', 'cloudinary']).default('mock'),
    PAYMENT_PROVIDER: z.enum(['mock', 'razorpay', 'stripe']).default('mock'),
    OTP_PROVIDER: z.enum(['mock', 'email', 'sms']).default('mock'),

    SMTP_HOST: z.string().trim().default(''),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
    SMTP_USER: z.string().default(''),
    SMTP_PASS: z.string().default(''),
    EMAIL_FROM: z.string().regex(/^[^\r\n]+$/, 'Invalid sender')
      .refine((value) => z.string().email().safeParse(value.match(/<([^<>]+)>$/)?.[1] || value).success, 'A valid sender email is required')
      .default('Online Chasmewala <support@onlinechasmewala.com>'),
    ADMIN_NOTIFICATION_EMAIL: z.string().email().default('support@onlinechasmewala.com'),

    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),

    RAZORPAY_KEY_ID: z.string().trim().optional(),
    RAZORPAY_KEY_SECRET: z.string().trim().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional(),

    SEED_ADMIN_EMAIL: z.string().email().default('admin@onlinechasmewala.com'),
    SEED_ADMIN_PASSWORD: z.string().min(6).default('Admin@123'),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
        if (
          val[key].length < 32 ||
          /change[_-]?me|please_use|replace[_-]?me|your[_-].*secret|default|boilerplate|dev[_-].*secret|test[_-].*secret/i.test(
            val[key]
          )
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message:
              'Production requires a strong, non-default JWT secret of at least 32 characters',
          });
        }
      }
      if (val.JWT_ACCESS_SECRET === val.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'Access and refresh secrets must be different',
        });
      }
      if (val.PAYMENT_PROVIDER === 'mock') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['PAYMENT_PROVIDER'],
          message: 'Mock payments are forbidden in production',
        });
      }
      if (val.OTP_PROVIDER === 'mock') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['OTP_PROVIDER'],
          message: 'Mock OTP provider is forbidden in production',
        });
      }
      if (val.UPLOAD_PROVIDER === 'mock') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['UPLOAD_PROVIDER'],
          message: 'Mock upload provider is forbidden in production',
        });
      }
      if (
        !val.SEED_ADMIN_PASSWORD ||
        val.SEED_ADMIN_PASSWORD === 'Admin@123' ||
        val.SEED_ADMIN_PASSWORD.length < 12 ||
        !/(?=.*[A-Za-z])(?=.*\d)/.test(val.SEED_ADMIN_PASSWORD) ||
        /^(admin|default|password|123456)/i.test(val.SEED_ADMIN_PASSWORD)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SEED_ADMIN_PASSWORD'],
          message:
            'Production rejects default or weak SEED_ADMIN_PASSWORD (must be at least 12 characters and not default)',
        });
      }
      if (!val.SEED_ADMIN_EMAIL || val.SEED_ADMIN_EMAIL === 'admin@onlinechasmewala.com') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SEED_ADMIN_EMAIL'],
          message:
            'Production rejects default SEED_ADMIN_EMAIL (use a dedicated production administrator address)',
        });
      }
    }
    if (val.UPLOAD_PROVIDER === 'cloudinary') {
      for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
        if (!val[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when UPLOAD_PROVIDER=cloudinary`,
          });
        }
      }
    }
    if (val.PAYMENT_PROVIDER === 'razorpay') {
      if (!val.RAZORPAY_KEY_ID) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RAZORPAY_KEY_ID'],
          message: 'RAZORPAY_KEY_ID is required when PAYMENT_PROVIDER=razorpay',
        });
      }
      if (!val.RAZORPAY_KEY_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RAZORPAY_KEY_SECRET'],
          message: 'RAZORPAY_KEY_SECRET is required when PAYMENT_PROVIDER=razorpay',
        });
      }
    }
  });

const parsed = schema.safeParse(process.env);
export { schema as envSchema };

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  • ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`\n❌ Invalid environment configuration:\n${issues}\n`);
  process.exit(1);
}

const raw = parsed.data;

/** Fully validated, immutable environment configuration. */
export const env = Object.freeze({
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isDev: raw.NODE_ENV === 'development',
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: raw.CLIENT_URL.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
});

export default env;
