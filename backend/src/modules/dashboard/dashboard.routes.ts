import { Router } from 'express';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { globalSearchQuerySchema, revenueQuerySchema } from './dashboard.schema.js';
import { getDashboardOverview, getRevenueReport, globalPosSearch } from './dashboard.service.js';
import { getStaffNotifications } from '../notifications/notifications.service.js';

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get('/overview', requirePermission('VIEW_REPORTS'), async (req, res) => {
  const data = await getDashboardOverview(req.user!.branchID);
  res.json(data);
});

dashboardRouter.get('/notifications', async (req, res) => {
  const result = await getStaffNotifications(req.user!);
  res.json(result);
});

dashboardRouter.get(
  '/revenue',
  requirePermission('VIEW_REPORTS'),
  validate({ query: revenueQuerySchema }),
  async (req, res) => {
    const { from, to } = req.query as unknown as { from: string; to: string };
    const rows = await getRevenueReport(from, to);
    res.json({ data: rows });
  },
);

dashboardRouter.get('/search', validate({ query: globalSearchQuerySchema }), async (req, res) => {
  const { q } = req.query as unknown as { q: string };
  const result = await globalPosSearch(q, req.user!.branchID);
  res.json(result);
});
