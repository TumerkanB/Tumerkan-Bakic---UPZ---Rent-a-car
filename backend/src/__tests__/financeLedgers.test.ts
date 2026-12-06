import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthUser } from '../middleware/auth.js';
import {
  batchIssueInvoicesSchema,
  financeListQuerySchema,
} from '../modules/finance/finance.schema.js';

test('finance schemas validate date ranges, invoice types, and batch issue payloads', () => {
  const parsed = financeListQuerySchema.parse({
    fromDate: '2026-01-01',
    toDate: '2026-12-31',
    invoiceType: 'Invoice',
    invoiceStatus: 'Issued',
  });
  assert.equal(parsed.fromDate, '2026-01-01');
  assert.equal(parsed.toDate, '2026-12-31');
  assert.equal(parsed.invoiceType, 'Invoice');

  assert.equal(financeListQuerySchema.safeParse({ fromDate: '01-01-2026' }).success, false);
  assert.equal(financeListQuerySchema.safeParse({ invoiceType: 'Receipt' }).success, false);

  assert.deepEqual(
    batchIssueInvoicesSchema.parse({ reservationIDs: ['12', 15] }).reservationIDs,
    [12, 15],
  );
  assert.equal(batchIssueInvoicesSchema.safeParse({ reservationIDs: [-1] }).success, false);
});

test('payments and invoices date-range filtering, summaries, and batch issue RBAC work end-to-end', async (t) => {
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

  const adminFinanceToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 1,
      username: 'financeadmin',
      email: 'finance@example.com',
      roleID: 1,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_PAYMENTS', 'MANAGE_INVOICES'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const readOnlyToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 2,
      username: 'viewer',
      email: 'viewer@example.com',
      roleID: 3,
      roleName: 'Employee',
      branchID: null,
      branchName: null,
      permissions: ['VIEW_REPORTS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const [samplePayRows] = await pool.query<(RowDataPacket & { day: string })[]>(
    `SELECT DATE_FORMAT(paidAt, '%Y-%m-%d') AS day FROM payment ORDER BY paidAt DESC LIMIT 1`,
  );
  const [sampleInvRows] = await pool.query<(RowDataPacket & { day: string })[]>(
    `SELECT DATE_FORMAT(issuedAt, '%Y-%m-%d') AS day FROM invoice ORDER BY issuedAt DESC LIMIT 1`,
  );
  assert.ok(samplePayRows[0], 'Expected at least one payment record');
  assert.ok(sampleInvRows[0], 'Expected at least one invoice record');

  // 1. Payments date range filtering includes matching day and excludes far-future window
  const payMatchRes = await fetch(
    `${baseUrl}/payments?fromDate=${samplePayRows[0].day}&toDate=${samplePayRows[0].day}`,
    { headers: { Authorization: `Bearer ${adminFinanceToken}` } },
  );
  assert.equal(payMatchRes.status, 200);
  const payMatchJson = (await payMatchRes.json()) as {
    data: Array<{ paidAt: string }>;
    total: number;
    summary: { netAmountBase: number };
  };
  assert.ok(payMatchJson.total >= 1);
  assert.equal(typeof payMatchJson.summary.netAmountBase, 'number');

  const payEmptyRes = await fetch(
    `${baseUrl}/payments?fromDate=2099-01-01&toDate=2099-01-31`,
    { headers: { Authorization: `Bearer ${adminFinanceToken}` } },
  );
  assert.equal(payEmptyRes.status, 200);
  const payEmptyJson = (await payEmptyRes.json()) as {
    data: unknown[];
    total: number;
    summary: { netAmountBase: number };
  };
  assert.equal(payEmptyJson.total, 0);
  assert.equal(payEmptyJson.summary.netAmountBase, 0);

  // 2. Invoices date range + invoiceType filtering returns summaries
  const invMatchRes = await fetch(
    `${baseUrl}/invoices?fromDate=${sampleInvRows[0].day}&toDate=${sampleInvRows[0].day}&invoiceType=Invoice`,
    { headers: { Authorization: `Bearer ${adminFinanceToken}` } },
  );
  assert.equal(invMatchRes.status, 200);
  const invMatchJson = (await invMatchRes.json()) as {
    data: Array<{ invoiceType: string }>;
    total: number;
    summary: { totalSubtotal: number; totalTax: number; totalAmount: number };
  };
  assert.ok(invMatchJson.total >= 1);
  assert.equal(
    invMatchJson.data.every((inv) => inv.invoiceType === 'Invoice'),
    true,
  );
  assert.equal(typeof invMatchJson.summary.totalAmount, 'number');

  const invEmptyRes = await fetch(
    `${baseUrl}/invoices?fromDate=2099-01-01&toDate=2099-01-31`,
    { headers: { Authorization: `Bearer ${adminFinanceToken}` } },
  );
  assert.equal(invEmptyRes.status, 200);
  const invEmptyJson = (await invEmptyRes.json()) as {
    total: number;
    summary: { totalAmount: number };
  };
  assert.equal(invEmptyJson.total, 0);
  assert.equal(invEmptyJson.summary.totalAmount, 0);

  // 3. Batch issue enforces MANAGE_INVOICES permission and handles non-matching subsets cleanly
  const forbiddenBatch = await fetch(`${baseUrl}/invoices/issue-ready`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${readOnlyToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(forbiddenBatch.status, 403);

  const emptyBatchRes = await fetch(`${baseUrl}/invoices/issue-ready`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminFinanceToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reservationIDs: [99999999] }),
  });
  assert.equal(emptyBatchRes.status, 200);
  const emptyBatchJson = (await emptyBatchRes.json()) as {
    issuedCount: number;
    skippedOutdatedCount: number;
    failedCount: number;
  };
  assert.equal(emptyBatchJson.issuedCount, 0);
  assert.equal(emptyBatchJson.skippedOutdatedCount, 0);
  assert.equal(emptyBatchJson.failedCount, 0);
});
