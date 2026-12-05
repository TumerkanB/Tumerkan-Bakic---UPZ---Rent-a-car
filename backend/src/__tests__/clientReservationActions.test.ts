import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient, AuthUser } from '../middleware/auth.js';
import {
  cancelClientReservationSchema,
  requestDateChangeSchema,
} from '../modules/clientAccount/clientAccount.schema.js';
import { listReservationsQuerySchema } from '../modules/reservations/reservations.schema.js';

test('client cancel and date-change schemas validate payloads cleanly', () => {
  assert.equal(cancelClientReservationSchema.safeParse({ reason: '' }).success, false);
  assert.equal(cancelClientReservationSchema.safeParse({ reason: 'Changed travel plans' }).success, true);

  assert.equal(
    requestDateChangeSchema.safeParse({
      startDate: '2027-01-10T10:00',
      endDate: '2027-01-14T10:00',
      reason: 'Flight moved',
    }).success,
    true,
  );
  assert.equal(listReservationsQuerySchema.parse({ dateChangePending: 'true' }).dateChangePending, 'true');
});

test('client cancel and date-change request workflow works end-to-end with admin approval', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  let createdReservationId: number | null = null;

  t.after(async () => {
    if (createdReservationId !== null) {
      await pool
        .execute('DELETE FROM reservationcharge WHERE reservationID = ?', [createdReservationId])
        .catch(() => undefined);
      await pool
        .execute('DELETE FROM reservation WHERE reservationID = ?', [createdReservationId])
        .catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const [clients] = await pool.query<
    (RowDataPacket & { clientID: number; email: string; name: string; surname: string; username: string | null })[]
  >(
    `SELECT clientID, email, name, surname, username
     FROM client
     WHERE isActive = 1 AND dateOfBirth IS NOT NULL AND TIMESTAMPDIFF(YEAR, dateOfBirth, CURDATE()) >= 25
     ORDER BY clientID ASC LIMIT 2`,
  );
  const [cars] = await pool.query<(RowDataPacket & { carID: number })[]>(
    `SELECT v.carID FROM view_availablecars v LIMIT 1`,
  );
  const [admins] = await pool.query<
    (RowDataPacket & { userID: number; username: string; email: string; roleID: number })[]
  >(
    `SELECT u.userID, u.username, u.email, u.roleID
     FROM \`user\` u
     JOIN \`role\` r ON r.roleID = u.roleID
     WHERE u.isActive = 1 AND r.roleName = 'Admin'
     ORDER BY u.userID ASC LIMIT 1`,
  );

  assert.ok(clients[0] && clients[1], 'Expected at least 2 eligible active clients');
  assert.ok(cars[0], 'Expected an available car');
  assert.ok(admins[0], 'Expected an active Admin user');

  const ownerToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: clients[0].clientID,
      username: clients[0].username ?? 'owner',
      email: clients[0].email,
      name: clients[0].name,
      surname: clients[0].surname,
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const otherClientToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: clients[1].clientID,
      username: clients[1].username ?? 'other',
      email: clients[1].email,
      name: clients[1].name,
      surname: clients[1].surname,
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const employeeToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: admins[0].userID,
      username: 'employee-test',
      email: 'employee@example.com',
      roleID: 3,
      roleName: 'Employee',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_RESERVATIONS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const adminToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: admins[0].userID,
      username: admins[0].username,
      email: admins[0].email,
      roleID: admins[0].roleID,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_RESERVATIONS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // Create future booking (days +120..+122)
  const start = new Date(Date.now() + 120 * 24 * 60 * 60 * 1000);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 24 * 60 * 60 * 1000);

  const createRes = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      carID: cars[0].carID,
      startDate: start.toISOString().slice(0, 19),
      endDate: end.toISOString().slice(0, 19),
    }),
  });
  assert.equal(createRes.status, 201);
  createdReservationId = ((await createRes.json()) as { reservationID: number }).reservationID;

  // Client requests extending endDate by +1 day
  const extendedEnd = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  const reqChangeRes = await fetch(`${baseUrl}/client/account/reservations/${createdReservationId}/date-change`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startDate: start.toISOString().slice(0, 19),
      endDate: extendedEnd.toISOString().slice(0, 19),
      reason: 'Need one extra day',
    }),
  });
  assert.equal(reqChangeRes.status, 200);
  const reqChangeJson = (await reqChangeRes.json()) as { ok: boolean; estimatedPrice: number };
  assert.equal(reqChangeJson.ok, true);
  assert.ok(reqChangeJson.estimatedPrice > 0);

  // Another client cannot modify owner's reservation
  const alienReq = await fetch(`${baseUrl}/client/account/reservations/${createdReservationId}/date-change`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${otherClientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startDate: start.toISOString().slice(0, 19),
      endDate: extendedEnd.toISOString().slice(0, 19),
    }),
  });
  assert.equal(alienReq.status, 404);

  // POS filter returns pending date-change request
  const listPendingReq = await fetch(
    `${baseUrl}/reservations?dateChangePending=true&q=${createdReservationId}`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(listPendingReq.status, 200);
  const listPendingJson = (await listPendingReq.json()) as {
    data: { reservationID: number; dateChangeStatus: string | null }[];
  };
  assert.equal(listPendingJson.data.length, 1);
  assert.equal(listPendingJson.data[0]!.dateChangeStatus, 'Pending');

  // Non-admin Employee cannot approve date change
  const empApprove = await fetch(`${baseUrl}/reservations/${createdReservationId}/date-change/approve`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${employeeToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.equal(empApprove.status, 403);

  // Admin approves & applies date change
  const adminApprove = await fetch(`${baseUrl}/reservations/${createdReservationId}/date-change/approve`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ note: 'Approved extension' }),
  });
  assert.equal(adminApprove.status, 200);

  // Client requests another shift, then Admin declines it
  const shiftEnd = new Date(extendedEnd.getTime() + 24 * 60 * 60 * 1000);
  const secondReq = await fetch(`${baseUrl}/client/account/reservations/${createdReservationId}/date-change`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startDate: start.toISOString().slice(0, 19),
      endDate: shiftEnd.toISOString().slice(0, 19),
      reason: 'Second shift',
    }),
  });
  assert.equal(secondReq.status, 200);

  const adminReject = await fetch(`${baseUrl}/reservations/${createdReservationId}/date-change/reject`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ note: 'Car booked after that window' }),
  });
  assert.equal(adminReject.status, 200);

  // Client cancels own pending reservation
  const cancelRes = await fetch(`${baseUrl}/client/account/reservations/${createdReservationId}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reason: 'Trip postponed' }),
  });
  assert.equal(cancelRes.status, 200);

  // Account overview shows Cancelled + Rejected note
  const ovRes = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(ovRes.status, 200);
  const ovJson = (await ovRes.json()) as {
    reservations: { reservationID: number; status: string; dateChangeStatus: string | null; dateChangeNote: string | null }[];
  };
  const updated = ovJson.reservations.find((r) => r.reservationID === createdReservationId);
  assert.ok(updated);
  assert.equal(updated.status, 'Cancelled');
  assert.equal(updated.dateChangeStatus, 'Rejected');
  assert.equal(updated.dateChangeNote, 'Car booked after that window');

  // Cannot cancel twice
  const secondCancel = await fetch(`${baseUrl}/client/account/reservations/${createdReservationId}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reason: 'Again' }),
  });
  assert.equal(secondCancel.status, 400);
});
