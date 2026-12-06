import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthUser } from '../middleware/auth.js';

test('condition reports list and detail endpoints return inspection metadata, photos, and branch isolation', async (t) => {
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

  const [rows] = await pool.query<
    (RowDataPacket & { conditionID: number; reservationID: number; pickupBranchID: number; plate: string })[]
  >(
    `SELECT vc.conditionID, vc.reservationID, r.pickupBranchID, c.plate
     FROM vehiclecondition vc
     JOIN reservation r ON r.reservationID = vc.reservationID
     JOIN car c ON c.carID = r.carID
     ORDER BY vc.conditionID DESC
     LIMIT 1`,
  );
  const sample = rows[0];
  assert.ok(sample, 'Expected at least one vehicle condition report');

  const [branches] = await pool.query<(RowDataPacket & { branchID: number })[]>(
    `SELECT branchID FROM branch WHERE isActive = 1`,
  );

  const adminToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 1,
      username: 'resadmin',
      email: 'resadmin@example.com',
      roleID: 1,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_RESERVATIONS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const forbiddenToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 2,
      username: 'otherrole',
      email: 'other@example.com',
      roleID: 3,
      roleName: 'Employee',
      branchID: null,
      branchName: null,
      permissions: ['VIEW_REPORTS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // 1. RBAC guard blocks staff without MANAGE_RESERVATIONS
  const forbidRes = await fetch(`${baseUrl}/reservations/conditions`, {
    headers: { Authorization: `Bearer ${forbiddenToken}` },
  });
  assert.equal(forbidRes.status, 403);

  // 2. List includes condition reports with plate, clientName, and pickupBranch
  const listRes = await fetch(
    `${baseUrl}/reservations/conditions?q=${encodeURIComponent(sample.plate)}`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(listRes.status, 200);
  const listJson = (await listRes.json()) as {
    data: Array<{ conditionID: number; clientName?: string; pickupBranch?: string; plate: string }>;
  };
  const found = listJson.data.find((r) => r.conditionID === sample.conditionID);
  assert.ok(found, 'Expected sample condition report in search results');
  assert.ok(found.clientName);
  assert.ok(found.pickupBranch);

  // 3. Detail endpoint returns report, photos array, and comparison info
  const detailRes = await fetch(`${baseUrl}/reservations/conditions/${sample.conditionID}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(detailRes.status, 200);
  const detailJson = (await detailRes.json()) as {
    report: { conditionID: number; reservationID: number; plate: string; clientName: string };
    photos: unknown[];
    comparison: unknown;
  };
  assert.equal(detailJson.report.conditionID, sample.conditionID);
  assert.equal(detailJson.report.reservationID, sample.reservationID);
  assert.equal(detailJson.report.plate, sample.plate);
  assert.ok(Array.isArray(detailJson.photos));

  // 4. Invalid conditionID returns 400 and missing returns 404
  const badIdRes = await fetch(`${baseUrl}/reservations/conditions/abc`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(badIdRes.status, 400);

  const missingRes = await fetch(`${baseUrl}/reservations/conditions/99999999`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(missingRes.status, 404);

  // 5. Branch-restricted staff cannot view another branch's inspection report
  const otherBranch = branches.find((b) => b.branchID !== sample.pickupBranchID);
  if (otherBranch) {
    const branchToken = jwt.sign(
      {
        tokenType: 'staff',
        userID: 3,
        username: 'branchstaff',
        email: 'branch@example.com',
        roleID: 3,
        roleName: 'Employee',
        branchID: otherBranch.branchID,
        branchName: 'Other',
        permissions: ['MANAGE_RESERVATIONS'],
      } satisfies AuthUser,
      env.jwt.secret,
      { expiresIn: '5m' },
    );
    const branchRes = await fetch(`${baseUrl}/reservations/conditions/${sample.conditionID}`, {
      headers: { Authorization: `Bearer ${branchToken}` },
    });
    assert.equal(branchRes.status, 404);
  }
});
