import { z } from 'zod';

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const categoryBasePriceSchema = z.object({
  categoryID: z.coerce.number().int().positive(),
  dailyRate: z.coerce.number().positive(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
});

export const categorySeasonPriceSchema = z.object({
  categoryID: z.coerce.number().int().positive(),
  dailyRate: z.coerce.number().positive(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  seasonName: z.string().trim().min(1).max(50),
});

export const promoQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().optional(),
  isActive: z.enum(['0', '1']).optional(),
});

export const promoBodySchema = z.object({
  code: z.string().trim().min(2).max(30).transform((s) => s.toUpperCase()),
  description: z.string().trim().max(255).nullable().optional(),
  discountType: z.enum(['Percent', 'Fixed']),
  discountValue: z.coerce.number().positive(),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minDays: z.coerce.number().int().min(1).default(1),
  maxUses: z.coerce.number().int().min(1).nullable().optional(),
  categoryID: z.coerce.number().int().positive().nullable().optional(),
  isActive: z.boolean().default(true),
});

export const loyaltyTierBodySchema = z.object({
  tierName: z.string().trim().min(1).max(50),
  minCompletedRentals: z.coerce.number().int().min(1),
  discountPercent: z.coerce.number().positive().max(100),
  isActive: z.boolean().default(true),
});

export const rentalExtraBodySchema = z.object({
  extraName: z.string().trim().min(1).max(100),
  pricingType: z.enum(['PerDay', 'Flat']),
  unitPrice: z.coerce.number().min(0),
  isActive: z.boolean().default(true),
});
