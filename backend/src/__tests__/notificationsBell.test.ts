import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { ensureAuthNotificationSchema } from '../db/schemaUpdates.js';
import type { AuthClient, AuthUser } from '../middleware/auth.js';

test('HTTP integration: admin and client notifications bells track queues and unread read state', async (t) => {
  await ensureAuthNotificationSchema();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const clientEmail = `bell_client_${suffix}@rentacar.test`;
  const clientUsername = `bell_cl_${suffix}`;

  let tempClientId: number | null = null;
  const createdVerificationIds: number[] = [];
  const createdReservationIds: number[] = [];

  t.after(async () => {
    for (const rid of createdReservationIds) {
      await pool.execute('DELETE FROM reservationcharge WHERE reservationID = ?', [rid]).catch(() => undefined);
      await pool.execute('DELETE FROM reservation WHERE reservationID = ?', [rid]).catch(() => undefined);
    }
    for (const vid of createdVerificationIds) {
      await pool.execute('DELETE FROM verification WHERE verificationID = ?', [vid]).catch(() => undefined);
    }
    if (tempClientId !== null) {
      await pool
        .execute("DELETE FROM emaillog WHERE recipientType = 'client' AND recipientID = ?", [tempClientId])
        .catch(() => undefined);
      await pool.execute('DELETE FROM `client` WHERE clientID = ?', [tempClientId]).catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const [roleRows] = await pool.query<(RowDataPacket & { roleID: number })[]>(
    `SELECT roleID FROM \`role\` WHERE roleName = 'Admin' LIMIT 1`,
  );
  const [adminUserRows] = await pool.query<(RowDataPacket & { userID: number; username: string; email: string })[]>(
    `SELECT u.userID, u.username, u.email
     FROM \`user\` u
     JOIN \`role\` r ON r.roleID = u.roleID
     WHERE u.isActive = 1 AND r.roleName = 'Admin'
     ORDER BY u.userID ASC LIMIT 1`,
  );
  const [countryRows] = await pool.query<(RowDataPacket & { countryID: number })[]>(
    `SELECT countryID FROM country ORDER BY countryID ASC LIMIT 1`,
  );
  const [carRows] = await pool.query<(RowDataPacket & { carID: number; branchID: number })[]>(
    `SELECT v.carID, c.branchID
     FROM view_availablecars v
     JOIN car c ON c.carID = v.carID
     LIMIT 1`,
  );

  assert.ok(roleRows[0] && adminUserRows[0] && countryRows[0] && carRows[0]);

  const hash = await bcrypt.hash('BellPassword!123', 10);
  const [clInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO \`client\` (name, surname, email, username, password, dateOfBirth, isActive, bookingEmails)
     VALUES (?, ?, ?, ?, ?, '1991-06-20', 1, 1)`,
    ['Bell', 'Tester', clientEmail, clientUsername, hash],
  );
  tempClientId = clInsert.insertId;

  const adminToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: adminUserRows[0].userID,
      username: adminUserRows[0].username,
      email: adminUserRows[0].email,
      roleID: roleRows[0].roleID,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_RESERVATIONS', 'MANAGE_CLIENTS', 'VIEW_REPORTS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const reportOnlyToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: adminUserRows[0].userID,
      username: 'viewer-only',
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

  const clientToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: tempClientId,
      username: clientUsername,
      email: clientEmail,
      name: 'Bell',
      surname: 'Tester',
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // Unauthenticated access blocked
  const unauthRes = await fetch(`${baseUrl}/dashboard/notifications`);
  assert.equal(unauthRes.status, 401);

  // Viewer without MANAGE_RESERVATIONS / MANAGE_CLIENTS gets 0 actionable alerts
  const viewerRes = await fetch(`${baseUrl}/dashboard/notifications`, {
    headers: { Authorization: `Bearer ${reportOnlyToken}` },
  });
  assert.equal(viewerRes.status, 200);
  const viewerJson = (await viewerRes.json()) as { counts: { total: number }; items: unknown[] };
  assert.equal(viewerJson.counts.total, 0);
  assert.equal(viewerJson.items.length, 0);

  // Create approved DL + pending reservation + pending passport verification
  const [dlInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO verification (clientID, documentID, documentCountryID, documentType, issueDate, expiryDate, isVerified)
     VALUES (?, ?, ?, 'DrivingLicence', '2018-01-01', '2035-01-01', 0)`,
    [tempClientId, `DL-BELL-${suffix}`, countryRows[0].countryID],
  );
  createdVerificationIds.push(dlInsert.insertId);
  const approveDlRes = await fetch(`${baseUrl}/clients/documents/${dlInsert.insertId}/approve`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(approveDlRes.status, 200);

  const [ppInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO verification (clientID, documentID, documentCountryID, documentType, isVerified)
     VALUES (?, ?, ?, 'Passport', 0)`,
    [tempClientId, `PP-BELL-${suffix}`, countryRows[0].countryID],
  );
  createdVerificationIds.push(ppInsert.insertId);

  const start = new Date(Date.now() + 140 * 24 * 60 * 60 * 1000);
  start.setUTCHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 24 * 60 * 60 * 1000);
  const dcStart = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const dcEnd = new Date(end.getTime() + 24 * 60 * 60 * 1000);

  const resCreate = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientToken}`,
    },
    body: JSON.stringify({
      carID: carRows[0].carID,
      startDate: start.toISOString().slice(0, 19),
      endDate: end.toISOString().slice(0, 19),
    }),
  });
  assert.equal(resCreate.status, 201, await resCreate.clone().text());
  const { reservationID } = (await resCreate.json()) as { reservationID: number };
  createdReservationIds.push(reservationID);

  const dcReqRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/date-change`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientToken}`,
    },
    body: JSON.stringify({
      startDate: dcStart.toISOString().slice(0, 19),
      endDate: dcEnd.toISOString().slice(0, 19),
      reason: 'Need one extra day',
    }),
  });
  assert.equal(dcReqRes.status, 200);

  // Admin notifications bell reflects unconfirmed booking, date-change request, and pending passport verification
  const adminBellRes = await fetch(`${baseUrl}/dashboard/notifications`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminBellRes.status, 200);
  const adminBell = (await adminBellRes.json()) as {
    counts: {
      total: number;
      unconfirmedBookings: number;
      pendingDateChanges: number;
      pendingVerifications: number;
    };
    items: Array<{ id: string }>;
  };
  assert.ok(adminBell.counts.unconfirmedBookings >= 1);
  assert.ok(adminBell.counts.pendingDateChanges >= 1);
  assert.ok(adminBell.counts.pendingVerifications >= 1);
  assert.ok(adminBell.counts.total >= 3);
  assert.ok(adminBell.items.some((i) => i.id === `unconfirmed-${reservationID}`));
  assert.ok(adminBell.items.some((i) => i.id === `date-change-${reservationID}`));
  assert.ok(adminBell.items.some((i) => i.id === `verification-${ppInsert.insertId}`));

  // Admin approves date change & confirms booking -> triggers client notifications
  assert.equal(
    (
      await fetch(`${baseUrl}/reservations/${reservationID}/date-change/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ note: 'Approved cleanly' }),
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(`${baseUrl}/reservations/${reservationID}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).status,
    200,
  );

  // Client notifications list contains unread confirmed, date-change, verification, and payment_due alerts
  const clBellBefore = await fetch(`${baseUrl}/client/account/notifications`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(clBellBefore.status, 200);
  const clBeforeJson = (await clBellBefore.json()) as {
    unreadCount: number;
    items: Array<{ id: string; category: string; isRead: boolean }>;
  };
  assert.ok(clBeforeJson.unreadCount >= 3);
  assert.ok(clBeforeJson.items.some((i) => i.id === `res-confirmed-${reservationID}` && !i.isRead));
  assert.ok(clBeforeJson.items.some((i) => i.id === `ver-approved-${dlInsert.insertId}` && !i.isRead));
  assert.ok(clBeforeJson.items.some((i) => i.category === 'date_change_decision' && !i.isRead));

  // Client marks notifications read -> unreadCount drops to 0 cleanly
  const markReadRes = await fetch(`${baseUrl}/client/account/notifications/read`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(markReadRes.status, 200);

  // Backdate item timestamps slightly before NOW() only isn't needed if NOW() >= item timestamps,
  // wait: let's verify GET after read returns unreadCount === 0 (or items marked read).
  const clBellAfter = await fetch(`${baseUrl}/client/account/notifications`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(clBellAfter.status, 200);
  const clAfterJson = (await clBellAfter.json()) as {
    unreadCount: number;
    readAt: string | null;
    items: Array<{ isRead: boolean }>;
  };
  assert.ok(clAfterJson.readAt !== null);
  assert.equal(clAfterJson.unreadCount, 0);
  assert.ok(clAfterJson.items.every((i) => i.isRead));
});
