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
  declineReservationSchema,
  listReservationsQuerySchema,
} from '../modules/reservations/reservations.schema.js';

test('listReservationsQuerySchema and declineReservationSchema validate inputs cleanly', () => {
  assert.equal(listReservationsQuerySchema.parse({ confirmed: 'false' }).confirmed, 'false');
  assert.equal(listReservationsQuerySchema.parse({ confirmed: 'true' }).confirmed, 'true');
  assert.equal(listReservationsQuerySchema.safeParse({ confirmed: 'maybe' }).success, false);
  assert.equal(declineReservationSchema.safeParse({ reason: '  ' }).success, false);
  assert.equal(declineReservationSchema.parse({ reason: 'Vehicle unavailable' }).reason, 'Vehicle unavailable');
});

test('admin must confirm reservation before rental start and RBAC blocks non-admins', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  let createdReservationId: number | null = null;
  let declinedReservationId: number | null = null;

  t.after(async () => {
    for (const rid of [createdReservationId, declinedReservationId]) {
      if (rid !== null) {
        await pool.execute('DELETE FROM reservationcharge WHERE reservationID = ?', [rid]).catch(() => undefined);
        await pool.execute('DELETE FROM reservation WHERE reservationID = ?', [rid]).catch(() => undefined);
      }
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
     ORDER BY clientID ASC LIMIT 1`,
  );
  const [cars] = await pool.query<(RowDataPacket & { carID: number; branchID: number })[]>(
    `SELECT v.carID, c.branchID
     FROM view_availablecars v
     JOIN car c ON c.carID = v.carID
     LIMIT 1`,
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

  assert.ok(clients[0], 'Expected an eligible active client');
  assert.ok(cars[0], 'Expected an available priced car');
  assert.ok(admins[0], 'Expected an active Admin user');

  const clientToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: clients[0].clientID,
      username: clients[0].username ?? 'client-test',
      email: clients[0].email,
      name: clients[0].name,
      surname: clients[0].surname,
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

  // Use a far-future 2-day window to avoid overlap with existing reservations
  const start = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 24 * 60 * 60 * 1000);

  const createRes = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${clientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      carID: cars[0].carID,
      startDate: start.toISOString().slice(0, 19),
      endDate: end.toISOString().slice(0, 19),
    }),
  });
  assert.equal(createRes.status, 201);
  const createJson = (await createRes.json()) as { reservationID: number };
  createdReservationId = createJson.reservationID;

  // Client sees confirmedAt=null before Admin confirms
  const ovBefore = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(ovBefore.status, 200);
  const ovBeforeJson = (await ovBefore.json()) as {
    reservations: { reservationID: number; status: string; confirmedAt: string | null }[];
  };
  const pendingRow = ovBeforeJson.reservations.find((r) => r.reservationID === createdReservationId);
  assert.ok(pendingRow);
  assert.equal(pendingRow.status, 'Pending');
  assert.equal(pendingRow.confirmedAt, null);

  // Starting rental before admin confirmation is rejected
  const prematureStart = await fetch(`${baseUrl}/reservations/${createdReservationId}/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(prematureStart.status, 400);

  // Non-admin Employee cannot confirm reservations
  const empConfirm = await fetch(`${baseUrl}/reservations/${createdReservationId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${employeeToken}` },
  });
  assert.equal(empConfirm.status, 403);

  // Filter confirmed=false includes the unconfirmed reservation and returns only unconfirmed Pending rows
  const listUnconf = await fetch(`${baseUrl}/reservations?confirmed=false&q=${createdReservationId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(listUnconf.status, 200);
  const listUnconfJson = (await listUnconf.json()) as { data: { reservationID: number; confirmedAt: string | null }[] };
  const unconfMatch = listUnconfJson.data.find((r) => r.reservationID === createdReservationId);
  assert.ok(unconfMatch);
  assert.equal(unconfMatch.confirmedAt, null);
  assert.equal(
    listUnconfJson.data.every((r) => r.confirmedAt === null),
    true,
  );

  // Admin confirms the reservation
  const adminConfirm = await fetch(`${baseUrl}/reservations/${createdReservationId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminConfirm.status, 200);
  const confirmJson = (await adminConfirm.json()) as { ok: boolean; confirmedAt: string; confirmedBy: string | null };
  assert.equal(confirmJson.ok, true);
  assert.ok(confirmJson.confirmedAt);
  assert.equal(confirmJson.confirmedBy, admins[0].username);

  // Duplicate confirm returns 400
  const dupConfirm = await fetch(`${baseUrl}/reservations/${createdReservationId}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(dupConfirm.status, 400);

  // Client portal & POS filter now show confirmedAt populated
  const ovAfter = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(ovAfter.status, 200);
  const ovAfterJson = (await ovAfter.json()) as {
    reservations: { reservationID: number; confirmedAt: string | null; confirmedBy: string | null }[];
  };
  const confirmedRow = ovAfterJson.reservations.find((r) => r.reservationID === createdReservationId);
  assert.ok(confirmedRow?.confirmedAt);
  assert.equal(confirmedRow.confirmedBy, admins[0].username);

  const listConf = await fetch(`${baseUrl}/reservations?confirmed=true&q=${createdReservationId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(listConf.status, 200);
  const listConfJson = (await listConf.json()) as { data: { reservationID: number; confirmedAt: string | null }[] };
  const confMatch = listConfJson.data.find((r) => r.reservationID === createdReservationId);
  assert.ok(confMatch?.confirmedAt);
  assert.equal(
    listConfJson.data.every((r) => Boolean(r.confirmedAt)),
    true,
  );

  // Already-confirmed reservation cannot be declined (must use cancel instead)
  const declineConfirmed = await fetch(`${baseUrl}/reservations/${createdReservationId}/decline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Dates conflict' }),
  });
  assert.equal(declineConfirmed.status, 400);

  // Create a short-notice (<24h) unconfirmed booking and verify Admin decline skips late cancellation fees
  const soonStart = new Date(Date.now() + 4 * 60 * 60 * 1000);
  const soonEnd = new Date(soonStart.getTime() + 48 * 60 * 60 * 1000);
  const soonStartSql = soonStart.toISOString().slice(0, 19).replace('T', ' ');
  const soonEndSql = soonEnd.toISOString().slice(0, 19).replace('T', ' ');

  const [soonCars] = await pool.query<(RowDataPacket & { carID: number })[]>(
    `SELECT c.carID
     FROM car c
     JOIN branch br ON br.branchID = c.branchID AND br.isActive = 1
     WHERE c.status = 'Available'
       AND fn_is_car_available(c.carID, ?, ?, NULL) = 1
       AND fn_car_check(c.carID, ?) IS NULL
       AND fn_calculate_price(c.carID, ?, ?) IS NOT NULL
     ORDER BY c.carID ASC LIMIT 1`,
    [soonStartSql, soonEndSql, soonEndSql, soonStartSql, soonEndSql],
  );
  assert.ok(soonCars[0], 'Expected an available car for short-notice decline test');

  const createDeclineTarget = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clientToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      carID: soonCars[0].carID,
      startDate: soonStart.toISOString().slice(0, 19),
      endDate: soonEnd.toISOString().slice(0, 19),
    }),
  });
  assert.equal(createDeclineTarget.status, 201);
  declinedReservationId = ((await createDeclineTarget.json()) as { reservationID: number }).reservationID;

  // Non-admin Employee is blocked from declining
  const empDecline = await fetch(`${baseUrl}/reservations/${declinedReservationId}/decline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${employeeToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Identity mismatch' }),
  });
  assert.equal(empDecline.status, 403);

  // Admin declines with preset reason; verifies status=Cancelled, reason stored, and 0 CancellationFee rows
  const adminDecline = await fetch(`${baseUrl}/reservations/${declinedReservationId}/decline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'Vehicle unavailable' }),
  });
  assert.equal(adminDecline.status, 200);
  const declineJson = (await adminDecline.json()) as { ok: boolean; status: string; reason: string };
  assert.equal(declineJson.ok, true);
  assert.equal(declineJson.status, 'Cancelled');
  assert.equal(declineJson.reason, 'Declined by admin: Vehicle unavailable');

  const [feeRows] = await pool.query<(RowDataPacket & { cnt: number })[]>(
    `SELECT COUNT(*) AS cnt
     FROM reservationcharge
     WHERE reservationID = ? AND chargeType = 'CancellationFee'`,
    [declinedReservationId],
  );
  assert.equal(Number(feeRows[0]?.cnt ?? 0), 0);

  const clientOvDeclined = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(clientOvDeclined.status, 200);
  const ovDeclinedJson = (await clientOvDeclined.json()) as {
    reservations: { reservationID: number; status: string; cancellationReason?: string | null }[];
  };
  const declinedRow = ovDeclinedJson.reservations.find((r) => r.reservationID === declinedReservationId);
  assert.equal(declinedRow?.status, 'Cancelled');
  assert.equal(declinedRow?.cancellationReason, 'Declined by admin: Vehicle unavailable');
});
