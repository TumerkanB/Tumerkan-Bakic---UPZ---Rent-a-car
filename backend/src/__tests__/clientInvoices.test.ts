import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient, AuthUser } from '../middleware/auth.js';

test('client invoice list and detail endpoints return owner invoices with line items and block other clients', async (t) => {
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

  const [invRows] = await pool.query<
    (RowDataPacket & {
      invoiceID: number;
      invoiceNumber: string;
      reservationID: number;
      clientID: number;
      email: string;
      name: string;
      surname: string;
      username: string | null;
    })[]
  >(
    `SELECT i.invoiceID, i.invoiceNumber, i.reservationID,
            r.clientID, cl.email, cl.name, cl.surname, cl.username
     FROM invoice i
     JOIN reservation r ON r.reservationID = i.reservationID
     JOIN client cl ON cl.clientID = r.clientID
     WHERE cl.isActive = 1 AND i.status = 'Issued'
     ORDER BY i.invoiceID DESC
     LIMIT 1`,
  );
  const sample = invRows[0];
  assert.ok(sample, 'Expected at least one issued invoice for an active client');

  const [otherClients] = await pool.query<
    (RowDataPacket & { clientID: number; email: string; name: string; surname: string; username: string | null })[]
  >(
    `SELECT clientID, email, name, surname, username
     FROM client
     WHERE isActive = 1 AND clientID <> ?
     ORDER BY clientID ASC
     LIMIT 1`,
    [sample.clientID],
  );
  assert.ok(otherClients[0], 'Expected a second active client');

  const ownerToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: sample.clientID,
      username: sample.username ?? 'owner',
      email: sample.email,
      name: sample.name,
      surname: sample.surname,
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const otherToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: otherClients[0].clientID,
      username: otherClients[0].username ?? 'other',
      email: otherClients[0].email,
      name: otherClients[0].name,
      surname: otherClients[0].surname,
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const staffToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 1,
      username: 'staff',
      email: 'staff@example.com',
      roleID: 1,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_INVOICES'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // 1. Account overview includes owner's invoice
  const overviewRes = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(overviewRes.status, 200);
  const overview = (await overviewRes.json()) as {
    invoices: Array<{ invoiceID: number; invoiceNumber: string; carPlate?: string }>;
  };
  const listed = overview.invoices.find((inv) => inv.invoiceID === sample.invoiceID);
  assert.ok(listed, 'Expected invoice in GET /client/account response');
  assert.equal(listed.invoiceNumber, sample.invoiceNumber);

  // 2. Owner can fetch full invoice detail + lines
  const detailRes = await fetch(`${baseUrl}/client/account/invoices/${sample.invoiceID}`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(detailRes.status, 200);
  const detail = (await detailRes.json()) as {
    invoice: { invoiceID: number; invoiceNumber: string; reservationID: number; total: number };
    lines: Array<{ lineNo: number; description: string; amount: number }>;
  };
  assert.equal(detail.invoice.invoiceID, sample.invoiceID);
  assert.equal(detail.invoice.invoiceNumber, sample.invoiceNumber);
  assert.equal(detail.invoice.reservationID, sample.reservationID);
  assert.ok(detail.lines.length >= 1, 'Expected at least one line item');

  // 3. Another client cannot view or list owner's invoice
  const forbiddenDetailRes = await fetch(`${baseUrl}/client/account/invoices/${sample.invoiceID}`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.equal(forbiddenDetailRes.status, 404);

  const otherOverviewRes = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.equal(otherOverviewRes.status, 200);
  const otherOverview = (await otherOverviewRes.json()) as {
    invoices: Array<{ invoiceID: number }>;
  };
  assert.equal(
    otherOverview.invoices.some((inv) => inv.invoiceID === sample.invoiceID),
    false,
  );

  // 4. Invalid invoice ID returns 400 and staff JWT is rejected on client endpoint
  const badIdRes = await fetch(`${baseUrl}/client/account/invoices/not-a-number`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(badIdRes.status, 400);

  const staffRes = await fetch(`${baseUrl}/client/account/invoices/${sample.invoiceID}`, {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(staffRes.status, 403);
});
