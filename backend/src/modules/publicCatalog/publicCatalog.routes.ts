import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { clientBookingQuoteSchema, type ClientBookingQuoteInput } from '../clientAccount/clientAccount.schema.js';
import { getPublicBookingQuote } from '../clientAccount/clientAccount.service.js';
import { listBranches, listCategories } from '../fleet/fleet.service.js';
import { publicCarsSearchSchema, type PublicCarsSearchQuery } from './publicCatalog.schema.js';
import { getAllGeo, getPublicCarDetail, getPublicFilterOptions, getPublicLocations, listPublicRentalExtras, searchPublicCars } from './publicCatalog.service.js';

export const publicCatalogRouter = Router();

publicCatalogRouter.get('/locations', async (_req, res) => {
  const locations = await getPublicLocations();
  res.json(locations);
});

publicCatalogRouter.get('/geo', async (_req, res) => {
  const geo = await getAllGeo();
  res.json(geo);
});

publicCatalogRouter.get('/filter-options', async (_req, res) => {
  const options = await getPublicFilterOptions();
  res.json(options);
});

publicCatalogRouter.get('/cars', validate({ query: publicCarsSearchSchema }), async (req, res) => {
  const query = req.query as unknown as PublicCarsSearchQuery;
  const result = await searchPublicCars(query);
  res.json(result);
});

publicCatalogRouter.post('/cars/quote', validate({ body: clientBookingQuoteSchema }), async (req, res) => {
  const input = req.body as ClientBookingQuoteInput;
  const quote = await getPublicBookingQuote(input);
  res.json(quote);
});

publicCatalogRouter.get('/cars/:carID', async (req, res) => {
  const carID = Number(req.params.carID);
  if (!Number.isInteger(carID) || carID <= 0) {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid vehicle ID' } });
    return;
  }
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
  const detail = await getPublicCarDetail(carID, startDate, endDate);
  res.json(detail);
});

publicCatalogRouter.get('/branches', async (_req, res) => {
  const branches = await listBranches();
  res.json({ items: branches.filter((b) => b.isActive === 1) });
});

publicCatalogRouter.get('/categories', async (_req, res) => {
  const categories = await listCategories();
  res.json({ items: categories });
});

publicCatalogRouter.get('/extras', async (_req, res) => {
  const extras = await listPublicRentalExtras();
  res.json({ items: extras });
});
