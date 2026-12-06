import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173,http://localhost:5174'),

  DB_HOST: z.string().min(1, 'DB_HOST is required'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1, 'DB_USER is required'),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1).default('rentacar'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().min(1).default('8h'),

  UPLOAD_DIR: z.string().min(1).default('./uploads'),
  PUBLIC_BASE_URL: z.string().min(1).default('http://localhost:4000'),

  STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ENDPOINT: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_PUBLIC_URL: z.string().optional(),

  CLIENT_PORTAL_URL: z.string().min(1).default('http://localhost:5173'),
  BUSINESS_PORTAL_URL: z.string().min(1).default('http://localhost:5174'),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.enum(['true', 'false']).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().min(1).default('RentACar <no-reply@rentacar.local>'),

  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
}).superRefine((val, ctx) => {
  if (val.STORAGE_DRIVER === 'r2') {
    const required: (keyof typeof val)[] = [
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET',
      'R2_PUBLIC_URL',
    ];
    for (const key of required) {
      if (!val[key]) {
        ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required when STORAGE_DRIVER=r2` });
      }
    }
    if (!val.R2_ACCOUNT_ID && !val.R2_ENDPOINT) {
      ctx.addIssue({
        code: 'custom',
        path: ['R2_ACCOUNT_ID'],
        message: 'R2_ACCOUNT_ID or R2_ENDPOINT is required when STORAGE_DRIVER=r2',
      });
    }
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;

export const env = Object.freeze({
  nodeEnv: data.NODE_ENV,
  isProduction: data.NODE_ENV === 'production',
  port: data.PORT,
  corsOrigins: Object.freeze(
    data.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  ),
  db: Object.freeze({
    host: data.DB_HOST,
    port: data.DB_PORT,
    user: data.DB_USER,
    password: data.DB_PASSWORD,
    database: data.DB_NAME,
    connectionLimit: data.DB_CONNECTION_LIMIT,
  }),
  jwt: Object.freeze({
    secret: data.JWT_SECRET,
    expiresIn: data.JWT_EXPIRES_IN,
  }),
  uploadDir: data.UPLOAD_DIR,
  publicBaseUrl: data.PUBLIC_BASE_URL.replace(/\/+$/, ''),
  storage: Object.freeze({
    driver: data.STORAGE_DRIVER,
    r2: Object.freeze({
      accountId: data.R2_ACCOUNT_ID ?? '',
      endpoint:
        data.R2_ENDPOINT ??
        (data.R2_ACCOUNT_ID ? `https://${data.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : ''),
      accessKeyId: data.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: data.R2_SECRET_ACCESS_KEY ?? '',
      bucket: data.R2_BUCKET ?? '',
      publicUrl: (data.R2_PUBLIC_URL ?? '')
        .replace(/\/+$/, '')
        .replace(/^(?!https?:\/\/)(.+)$/i, 'https://$1'),
    }),
  }),
  portals: Object.freeze({
    clientUrl: data.CLIENT_PORTAL_URL.replace(/\/+$/, ''),
    businessUrl: data.BUSINESS_PORTAL_URL.replace(/\/+$/, ''),
  }),
  smtp: Object.freeze({
    host: data.SMTP_HOST?.trim() ?? '',
    port: data.SMTP_PORT,
    secure: data.SMTP_SECURE ? data.SMTP_SECURE === 'true' : data.SMTP_PORT === 465,
    user: data.SMTP_USER?.trim() ?? '',
    pass: data.SMTP_PASS ?? '',
    from: data.SMTP_FROM.trim(),
  }),
  trustProxy: data.TRUST_PROXY,
});
