import { z } from 'zod';

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const settingKeyParamSchema = z.object({
  key: z.string().trim().min(1).max(50),
});

export const settingUpdateSchema = z.object({
  settingValue: z.coerce.number().min(0),
  description: z.string().trim().max(255).nullable().optional(),
});

export const taxAppliesToParamSchema = z.object({
  appliesTo: z.string().trim().min(1).max(20),
});

export const taxUpdateSchema = z.object({
  taxName: z.string().trim().min(1).max(50),
  ratePercent: z.coerce.number().min(0).max(100),
});

export const currencyCodeParamSchema = z.object({
  code: z.string().trim().length(3).transform((s) => s.toUpperCase()),
});

export const currencyCreateSchema = z.object({
  currencyCode: z.string().trim().length(3).transform((s) => s.toUpperCase()),
  currencyName: z.string().trim().min(1).max(50),
  exchangeRateToBase: z.coerce.number().positive(),
  isBase: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const currencyUpdateSchema = z.object({
  currencyName: z.string().trim().min(1).max(50),
  exchangeRateToBase: z.coerce.number().positive(),
  isBase: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().optional(),
  roleID: z.coerce.number().int().positive().optional(),
  isActive: z.enum(['0', '1']).optional(),
});

export const userCreateSchema = z.object({
  username: z.string().trim().min(3).max(100).regex(/^\S+$/, 'Username cannot contain spaces'),
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(128),
  roleID: z.coerce.number().int().positive(),
  branchID: z.coerce.number().int().positive().nullable().optional(),
  isActive: z.boolean().default(true),
});

export const userUpdateSchema = z.object({
  username: z.string().trim().min(3).max(100).regex(/^\S+$/, 'Username cannot contain spaces'),
  email: z.string().trim().email().max(255),
  roleID: z.coerce.number().int().positive(),
  branchID: z.coerce.number().int().positive().nullable().optional(),
  isActive: z.boolean().default(true),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(6).max(128),
});

export const roleIdParamSchema = z.object({
  roleID: z.coerce.number().int().positive(),
});

export const rolePermissionsBodySchema = z.object({
  permissionIDs: z.array(z.coerce.number().int().positive()),
});

export const auditListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().optional(),
});

export const emailLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  eventType: z.string().trim().optional(),
  deliveryStatus: z.enum(['sent', 'logged', 'skipped_opt_out', 'failed']).optional(),
  q: z.string().trim().optional(),
});
