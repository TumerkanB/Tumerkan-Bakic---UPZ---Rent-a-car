import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthUser } from '../middleware/auth.js';

test('HTTP integration: health, public catalog, not-found, and Admin RBAC guard', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const healthJson = (await healthRes.json()) as { status: string; database: { ok: boolean } };
  assert.equal(healthJson.status, 'ok');
  assert.equal(healthJson.database.ok, true);

  const locRes = await fetch(`${baseUrl}/public/locations`);
  assert.equal(locRes.status, 200);

  const carRes = await fetch(`${baseUrl}/public/cars/1`);
  assert.equal(carRes.status, 200);
  const carJson = (await carRes.json()) as { car: { carID: number }; images: unknown[] };
  assert.equal(carJson.car.carID, 1);
  assert.ok(Array.isArray(carJson.images));

  const missingRes = await fetch(`${baseUrl}/does-not-exist`);
  assert.equal(missingRes.status, 404);

  const unauthAdminRes = await fetch(`${baseUrl}/admin/settings`);
  assert.equal(unauthAdminRes.status, 401);

  const empPayload: AuthUser = {
    tokenType: 'staff',
    userID: 999,
    username: 'emp',
    email: 'emp@example.com',
    roleID: 3,
    roleName: 'Employee',
    branchID: 1,
    branchName: 'Test',
    permissions: ['VIEW_REPORTS'],
  };
  const empToken = jwt.sign(empPayload, env.jwt.secret, { expiresIn: '5m' });
  const forbiddenAdminRes = await fetch(`${baseUrl}/admin/settings`, {
    headers: { Authorization: `Bearer ${empToken}` },
  });
  assert.equal(forbiddenAdminRes.status, 403);

  const adminPayload: AuthUser = { ...empPayload, roleID: 1, roleName: 'Admin' };
  const adminToken = jwt.sign(adminPayload, env.jwt.secret, { expiresIn: '5m' });
  const okAdminRes = await fetch(`${baseUrl}/admin/settings`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(okAdminRes.status, 200);
});
