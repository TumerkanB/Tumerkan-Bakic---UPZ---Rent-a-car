import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  categoryBasePriceSchema,
  categorySeasonPriceSchema,
  idParamSchema,
  loyaltyTierBodySchema,
  promoBodySchema,
  promoQuerySchema,
  rentalExtraBodySchema,
} from './pricing.schema.js';
import {
  createExtra,
  createLoyaltyTier,
  createPromo,
  deleteCategoryPrice,
  deleteExtra,
  deleteLoyaltyTier,
  deletePromo,
  listCategoryPrices,
  listExtras,
  listLoyaltyTiers,
  listPromos,
  setCategoryBasePrice,
  setCategorySeasonPrice,
  toggleExtra,
  toggleLoyaltyTier,
  togglePromo,
  updateExtra,
  updateLoyaltyTier,
  updatePromo,
} from './pricing.service.js';

export const pricingRouter = Router();
pricingRouter.use(authenticate);

// Category Prices (MANAGE_PRICES)
pricingRouter.get('/category-prices', requirePermission('MANAGE_PRICES'), async (req, res) => {
  const categoryID = req.query.categoryID ? Number(req.query.categoryID) : undefined;
  const data = await listCategoryPrices(Number.isFinite(categoryID) ? categoryID : undefined);
  res.json({ data });
});

pricingRouter.post(
  '/category-prices/base',
  requirePermission('MANAGE_PRICES'),
  validate({ body: categoryBasePriceSchema }),
  async (req, res) => {
    await setCategoryBasePrice(req.user!.userID, req.body);
    res.status(201).json({ ok: true });
  },
);

pricingRouter.post(
  '/category-prices/season',
  requirePermission('MANAGE_PRICES'),
  validate({ body: categorySeasonPriceSchema }),
  async (req, res) => {
    await setCategorySeasonPrice(req.user!.userID, req.body);
    res.status(201).json({ ok: true });
  },
);

pricingRouter.delete(
  '/category-prices/:id',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await deleteCategoryPrice(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);

// Promo Codes (MANAGE_PROMOS)
pricingRouter.get(
  '/promos',
  requirePermission('MANAGE_PROMOS'),
  validate({ query: promoQuerySchema }),
  async (req, res) => {
    const q = req.query as unknown as { page: number; pageSize: number; q?: string; isActive?: string };
    const result = await listPromos(q);
    res.json(result);
  },
);

pricingRouter.post(
  '/promos',
  requirePermission('MANAGE_PROMOS'),
  validate({ body: promoBodySchema }),
  async (req, res) => {
    const result = await createPromo(req.user!.userID, req.body);
    res.status(201).json(result);
  },
);

pricingRouter.put(
  '/promos/:id',
  requirePermission('MANAGE_PROMOS'),
  validate({ params: idParamSchema, body: promoBodySchema }),
  async (req, res) => {
    await updatePromo(req.user!.userID, Number(req.params.id), req.body);
    res.json({ ok: true });
  },
);

pricingRouter.patch(
  '/promos/:id/toggle',
  requirePermission('MANAGE_PROMOS'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await togglePromo(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);

pricingRouter.delete(
  '/promos/:id',
  requirePermission('MANAGE_PROMOS'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await deletePromo(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);

// Loyalty Tiers (MANAGE_PRICES)
pricingRouter.get('/loyalty-tiers', requirePermission('MANAGE_PRICES'), async (_req, res) => {
  const data = await listLoyaltyTiers();
  res.json({ data });
});

pricingRouter.post(
  '/loyalty-tiers',
  requirePermission('MANAGE_PRICES'),
  validate({ body: loyaltyTierBodySchema }),
  async (req, res) => {
    const result = await createLoyaltyTier(req.user!.userID, req.body);
    res.status(201).json(result);
  },
);

pricingRouter.put(
  '/loyalty-tiers/:id',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema, body: loyaltyTierBodySchema }),
  async (req, res) => {
    await updateLoyaltyTier(req.user!.userID, Number(req.params.id), req.body);
    res.json({ ok: true });
  },
);

pricingRouter.patch(
  '/loyalty-tiers/:id/toggle',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await toggleLoyaltyTier(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);

pricingRouter.delete(
  '/loyalty-tiers/:id',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await deleteLoyaltyTier(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);

// Rental Extras (MANAGE_PRICES)
pricingRouter.get('/extras', requirePermission('MANAGE_PRICES'), async (_req, res) => {
  const data = await listExtras();
  res.json({ data });
});

pricingRouter.post(
  '/extras',
  requirePermission('MANAGE_PRICES'),
  validate({ body: rentalExtraBodySchema }),
  async (req, res) => {
    const result = await createExtra(req.user!.userID, req.body);
    res.status(201).json(result);
  },
);

pricingRouter.put(
  '/extras/:id',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema, body: rentalExtraBodySchema }),
  async (req, res) => {
    await updateExtra(req.user!.userID, Number(req.params.id), req.body);
    res.json({ ok: true });
  },
);

pricingRouter.patch(
  '/extras/:id/toggle',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await toggleExtra(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);

pricingRouter.delete(
  '/extras/:id',
  requirePermission('MANAGE_PRICES'),
  validate({ params: idParamSchema }),
  async (req, res) => {
    await deleteExtra(req.user!.userID, Number(req.params.id));
    res.json({ ok: true });
  },
);
