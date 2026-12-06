import { Router } from 'express';
import { authenticate, requireAdmin, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  auditListQuerySchema,
  currencyCodeParamSchema,
  currencyCreateSchema,
  currencyUpdateSchema,
  emailLogQuerySchema,
  idParamSchema,
  resetPasswordSchema,
  roleIdParamSchema,
  rolePermissionsBodySchema,
  settingKeyParamSchema,
  settingUpdateSchema,
  taxAppliesToParamSchema,
  taxUpdateSchema,
  userCreateSchema,
  userListQuerySchema,
  userUpdateSchema,
} from './admin.schema.js';
import {
  createCurrency,
  createUser,
  deleteCurrency,
  getRolesAndPermissions,
  listCarPriceAuditLogs,
  listCategoryPriceAuditLogs,
  listCurrencies,
  listSettings,
  listTaxRules,
  listUsers,
  resetUserPassword,
  toggleCurrency,
  unlockUser,
  updateCurrency,
  updateRolePermissions,
  updateSetting,
  updateTaxRule,
  updateUser,
} from './admin.service.js';
import { listEmailLogs } from '../notifications/email.service.js';

export const adminRouter = Router();
adminRouter.use(authenticate, requireAdmin());

// Settings
adminRouter.get('/settings', async (_req, res) => {
  const data = await listSettings();
  res.json({ data });
});

adminRouter.put('/settings/:key', validate({ params: settingKeyParamSchema, body: settingUpdateSchema }), async (req, res) => {
  await updateSetting(req.user!.userID, String(req.params.key), req.body);
  res.json({ ok: true });
});

// Tax Rules
adminRouter.get('/tax-rules', async (_req, res) => {
  const data = await listTaxRules();
  res.json({ data });
});

adminRouter.put(
  '/tax-rules/:appliesTo',
  validate({ params: taxAppliesToParamSchema, body: taxUpdateSchema }),
  async (req, res) => {
    await updateTaxRule(req.user!.userID, String(req.params.appliesTo), req.body);
    res.json({ ok: true });
  },
);

// Currencies
adminRouter.get('/currencies', async (_req, res) => {
  const data = await listCurrencies();
  res.json({ data });
});

adminRouter.post('/currencies', validate({ body: currencyCreateSchema }), async (req, res) => {
  await createCurrency(req.user!.userID, req.body);
  res.status(201).json({ ok: true });
});

adminRouter.put(
  '/currencies/:code',
  validate({ params: currencyCodeParamSchema, body: currencyUpdateSchema }),
  async (req, res) => {
    await updateCurrency(req.user!.userID, String(req.params.code), req.body);
    res.json({ ok: true });
  },
);

adminRouter.patch('/currencies/:code/toggle', validate({ params: currencyCodeParamSchema }), async (req, res) => {
  await toggleCurrency(req.user!.userID, String(req.params.code));
  res.json({ ok: true });
});

adminRouter.delete('/currencies/:code', validate({ params: currencyCodeParamSchema }), async (req, res) => {
  await deleteCurrency(req.user!.userID, String(req.params.code));
  res.json({ ok: true });
});

// Users
adminRouter.get('/users', validate({ query: userListQuerySchema }), async (req, res) => {
  const q = req.query as unknown as {
    page: number;
    pageSize: number;
    q?: string;
    roleID?: number;
    isActive?: string;
  };
  const result = await listUsers(q);
  res.json(result);
});

adminRouter.post('/users', validate({ body: userCreateSchema }), async (req, res) => {
  const result = await createUser(req.user!.userID, req.body);
  res.status(201).json(result);
});

adminRouter.put('/users/:id', validate({ params: idParamSchema, body: userUpdateSchema }), async (req, res) => {
  await updateUser(req.user!.userID, Number(req.params.id), req.body);
  res.json({ ok: true });
});

adminRouter.post(
  '/users/:id/reset-password',
  validate({ params: idParamSchema, body: resetPasswordSchema }),
  async (req, res) => {
    await resetUserPassword(req.user!.userID, Number(req.params.id), req.body.password);
    res.json({ ok: true });
  },
);

adminRouter.post('/users/:id/unlock', validate({ params: idParamSchema }), async (req, res) => {
  await unlockUser(req.user!.userID, Number(req.params.id));
  res.json({ ok: true });
});

// Roles & Permissions
adminRouter.get('/roles', async (_req, res) => {
  const result = await getRolesAndPermissions();
  res.json(result);
});

adminRouter.put(
  '/roles/:roleID/permissions',
  validate({ params: roleIdParamSchema, body: rolePermissionsBodySchema }),
  async (req, res) => {
    await updateRolePermissions(req.user!.userID, Number(req.params.roleID), req.body.permissionIDs);
    res.json({ ok: true });
  },
);

// Transactional Email Outbox Logs
adminRouter.get('/email-logs', validate({ query: emailLogQuerySchema }), async (req, res) => {
  const q = req.query as unknown as {
    page: number;
    pageSize: number;
    eventType?: string;
    deliveryStatus?: string;
    q?: string;
  };
  const result = await listEmailLogs(q);
  res.json(result);
});

// Audit Logs Router (VIEW_REPORTS)
export const auditRouter = Router();
auditRouter.use(authenticate, requirePermission('VIEW_REPORTS'));

auditRouter.get('/car-prices', validate({ query: auditListQuerySchema }), async (req, res) => {
  const q = req.query as unknown as { page: number; pageSize: number; q?: string };
  const result = await listCarPriceAuditLogs(q);
  res.json(result);
});

auditRouter.get('/category-prices', validate({ query: auditListQuerySchema }), async (req, res) => {
  const q = req.query as unknown as { page: number; pageSize: number; q?: string };
  const result = await listCategoryPriceAuditLogs(q);
  res.json(result);
});
