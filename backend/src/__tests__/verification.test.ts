import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient, AuthUser } from '../middleware/auth.js';
import { submitClientVerificationSchema } from '../modules/clientAccount/clientAccount.schema.js';
import { documentsQueueQuerySchema } from '../modules/clients/clients.schema.js';

test('verification schemas validate driving licence dates and queue status filter', () => {
  const missingDates = submitClientVerificationSchema.safeParse({
    documentType: 'DrivingLicence',
    documentID: 'DL-12345',
    documentCountryID: 1,
  });
  assert.equal(missingDates.success, false);

  const validPassport = submitClientVerificationSchema.safeParse({
    documentType: 'Passport',
    documentID: 'P-998877',
    documentCountryID: 1,
    fileReference: 'https://cdn.example.com/passport.jpg',
  });
  assert.equal(validPassport.success, true);

  assert.equal(documentsQueueQuerySchema.parse({}).status, 'pending');
  assert.equal(documentsQueueQuerySchema.parse({ status: 'verified', q: 'anna' }).status, 'verified');
  assert.equal(documentsQueueQuerySchema.safeParse({ status: 'bogus' }).success, false);
});

test('client & admin verification flow works end-to-end with RBAC and DB triggers', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  let createdVerificationId: number | null = null;

  t.after(async () => {
    if (createdVerificationId !== null) {
      await pool.execute('DELETE FROM verification WHERE verificationID = ?', [createdVerificationId]).catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const [clients] = await pool.query<(RowDataPacket & { clientID: number; email: string; name: string; surname: string; username: string | null })[]>(
    'SELECT clientID, email, name, surname, username FROM client WHERE isActive = 1 LIMIT 1',
  );
  const [countries] = await pool.query<(RowDataPacket & { countryID: number })[]>(
    'SELECT countryID FROM country ORDER BY countryID ASC LIMIT 1',
  );
  const [users] = await pool.query<(RowDataPacket & { userID: number; username: string; email: string; roleID: number; branchID: number | null })[]>(
    'SELECT userID, username, email, roleID, branchID FROM user WHERE isActive = 1 ORDER BY userID ASC LIMIT 1',
  );

  assert.ok(clients[0], 'Expected at least 1 active client in DB');
  assert.ok(countries[0], 'Expected at least 1 country in DB');
  assert.ok(users[0], 'Expected at least 1 active staff user in DB');

  const clientPayload: AuthClient = {
    tokenType: 'client',
    clientID: clients[0].clientID,
    username: clients[0].username ?? 'client-test',
    email: clients[0].email,
    name: clients[0].name,
    surname: clients[0].surname,
  };
  const clientToken = jwt.sign(clientPayload, env.jwt.secret, { expiresIn: '5m' });

  const staffPayload: AuthUser = {
    tokenType: 'staff',
    userID: users[0].userID,
    username: users[0].username,
    email: users[0].email,
    roleID: users[0].roleID,
    roleName: 'Admin',
    branchID: users[0].branchID,
    branchName: 'Test Branch',
    permissions: ['MANAGE_CLIENTS'],
  };
  const staffToken = jwt.sign(staffPayload, env.jwt.secret, { expiresIn: '5m' });

  // RBAC checks
  assert.equal((await fetch(`${baseUrl}/clients/documents/queue`)).status, 401);
  assert.equal(
    (
      await fetch(`${baseUrl}/clients/documents/queue`, {
        headers: { Authorization: `Bearer ${clientToken}` },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await fetch(`${baseUrl}/client/account/verifications`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${staffToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      })
    ).status,
    403,
  );

  // Client submits driving licence verification with fileReference
  const docNum = `E2E-DL-${Date.now()}`;
  const fileRef = 'https://cdn.example.com/e2e-licence.jpg';
  const submitRes = await fetch(`${baseUrl}/client/account/verifications`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${clientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      documentType: 'DrivingLicence',
      documentID: docNum,
      documentCountryID: countries[0].countryID,
      attribute: 'Category B',
      issueDate: '2022-05-01',
      expiryDate: '2032-05-01',
      fileReference: fileRef,
    }),
  });
  assert.equal(submitRes.status, 201);
  const submitJson = (await submitRes.json()) as { verificationID: number };
  assert.ok(submitJson.verificationID > 0);
  createdVerificationId = submitJson.verificationID;

  // Client overview includes submitted document with isVerified=0 and fileReference
  const overviewRes = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(overviewRes.status, 200);
  const overviewJson = (await overviewRes.json()) as {
    verifications: { verificationID: number; documentID: string; isVerified: number; fileReference: string | null }[];
  };
  const mine = overviewJson.verifications.find((v) => v.verificationID === createdVerificationId);
  assert.ok(mine);
  assert.equal(mine.isVerified, 0);
  assert.equal(mine.fileReference, fileRef);

  // Staff sees it in pending queue + counts + client list
  const pendingQueueRes = await fetch(
    `${baseUrl}/clients/documents/queue?status=pending&q=${encodeURIComponent(docNum)}`,
    { headers: { Authorization: `Bearer ${staffToken}` } },
  );
  assert.equal(pendingQueueRes.status, 200);
  const pendingQueueJson = (await pendingQueueRes.json()) as {
    data: { verificationID: number; isVerified: number; fileReference: string | null; documentCountryID: number }[];
    counts: { total: number; pending: number; verified: number };
  };
  assert.equal(pendingQueueJson.data.length, 1);
  assert.equal(pendingQueueJson.data[0]!.verificationID, createdVerificationId);
  assert.equal(pendingQueueJson.data[0]!.fileReference, fileRef);
  assert.equal(pendingQueueJson.counts.pending + pendingQueueJson.counts.verified, pendingQueueJson.counts.total);

  // Staff approves document
  const approveRes = await fetch(`${baseUrl}/clients/documents/${createdVerificationId}/approve`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(approveRes.status, 200);

  // Staff sees it under verified filter
  const verifiedQueueRes = await fetch(
    `${baseUrl}/clients/documents/queue?status=verified&q=${encodeURIComponent(docNum)}`,
    { headers: { Authorization: `Bearer ${staffToken}` } },
  );
  assert.equal(verifiedQueueRes.status, 200);
  const verifiedQueueJson = (await verifiedQueueRes.json()) as {
    data: { verificationID: number; isVerified: number; verifiedBy: string | null }[];
  };
  assert.equal(verifiedQueueJson.data.length, 1);
  assert.equal(verifiedQueueJson.data[0]!.isVerified, 1);

  // Client cannot delete an already-verified document
  const delVerifiedRes = await fetch(`${baseUrl}/client/account/verifications/${createdVerificationId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(delVerifiedRes.status, 400);

  // Staff unverifies it while keeping fileReference
  const unverifyRes = await fetch(`${baseUrl}/clients/documents/${createdVerificationId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${staffToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      documentType: 'DrivingLicence',
      documentID: docNum,
      documentCountryID: countries[0].countryID,
      attribute: 'Category B',
      issueDate: '2022-05-01',
      expiryDate: '2032-05-01',
      fileReference: fileRef,
      isVerified: false,
    }),
  });
  assert.equal(unverifyRes.status, 200);

  // Client can now delete the pending submission cleanly
  const delPendingRes = await fetch(`${baseUrl}/client/account/verifications/${createdVerificationId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(delPendingRes.status, 204);
  createdVerificationId = null;
});
