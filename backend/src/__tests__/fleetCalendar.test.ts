import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient, AuthUser } from '../middleware/auth.js';
import { fleetCalendarQuerySchema } from '../modules/fleet/fleet.schema.js';

test('fleetCalendarQuerySchema validates date windows and bounds', () => {
  const parsed = fleetCalendarQuerySchema.parse({
    fromDate: '2027-10-01',
    days: '14',
    status: 'Available',
    includeCancelled: 'true',
  });
  assert.equal(parsed.fromDate, '2027-10-01');
  assert.equal(parsed.days, 14);
  assert.equal(parsed.status, 'Available');
  assert.equal(parsed.includeCancelled, 'true');

  assert.equal(fleetCalendarQuerySchema.safeParse({ fromDate: '10/01/2027' }).success, false);
  assert.equal(fleetCalendarQuerySchema.safeParse({ days: 60 }).success, false);
  assert.equal(fleetCalendarQuerySchema.safeParse({ days: 3 }).success, false);
});

test('fleet calendar endpoint returns overlapping reservations, maintenance events, occupancy, and branch scope', async (t) => {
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

  const fromDate = '2027-10-05';
  const startSql = '2027-10-08 10:00:00';
  const endSql = '2027-10-12 10:00:00';

  const [cars] = await pool.query<(RowDataPacket & { carID: number; branchID: number; plate: string })[]>(
    `SELECT c.carID, c.branchID, c.plate
     FROM car c
     JOIN branch br ON br.branchID = c.branchID AND br.isActive = 1
     WHERE c.status = 'Available'
       AND fn_is_car_available(c.carID, ?, ?, NULL) = 1
       AND fn_car_check(c.carID, ?) IS NULL
       AND fn_calculate_price(c.carID, ?, ?) IS NOT NULL
     ORDER BY c.carID ASC LIMIT 1`,
    [startSql, endSql, endSql, startSql, endSql],
  );
  const [clients] = await pool.query<
    (RowDataPacket & { clientID: number; email: string; name: string; surname: string; username: string | null })[]
  >(
    `SELECT c.clientID, c.email, c.name, c.surname, c.username
     FROM client c
     WHERE c.isActive = 1 AND fn_driver_check(c.clientID, ?, ?, 0) IS NULL
     ORDER BY c.clientID ASC LIMIT 1`,
    [startSql, endSql],
  );
  const [branches] = await pool.query<(RowDataPacket & { branchID: number })[]>(
    `SELECT branchID FROM branch WHERE isActive = 1 ORDER BY branchID ASC`,
  );

  assert.ok(cars[0], 'Expected an available car');
  assert.ok(clients[0], 'Expected an eligible verified client');
  assert.ok(branches[0], 'Expected active branches');

  const clientToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: clients[0].clientID,
      username: clients[0].username ?? 'clientcal',
      email: clients[0].email,
      name: clients[0].name,
      surname: clients[0].surname,
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const adminToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 1,
      username: 'admincal',
      email: 'admin@example.com',
      roleID: 1,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_CARS', 'MANAGE_RESERVATIONS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // Unauthenticated & client tokens cannot read staff fleet calendar
  const unauthRes = await fetch(`${baseUrl}/fleet/cars/calendar`);
  assert.equal(unauthRes.status, 401);

  const clientForbidden = await fetch(`${baseUrl}/fleet/cars/calendar`, {
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(clientForbidden.status, 403);

  // Create a booking in the 2027-10-05..18 window
  const bookRes = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clientToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      carID: cars[0].carID,
      startDate: '2027-10-08T10:00',
      endDate: '2027-10-12T10:00',
    }),
  });
  assert.equal(bookRes.status, 201);
  createdReservationId = ((await bookRes.json()) as { reservationID: number }).reservationID;

  // Fetch calendar filtered to car plate & 14 days
  const calRes = await fetch(
    `${baseUrl}/fleet/cars/calendar?fromDate=${fromDate}&days=14&search=${encodeURIComponent(cars[0].plate)}`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(calRes.status, 200);
  const calJson = (await calRes.json()) as {
    window: { fromDate: string; toDate: string; days: number };
    summary: { totalVehicles: number; occupancyPercent: number };
    cars: Array<{ carID: number; plate: string }>;
    reservations: Array<{ reservationID: number; carID: number; status: string }>;
    maintenance: unknown[];
  };
  assert.equal(calJson.window.fromDate, '2027-10-05');
  assert.equal(calJson.window.toDate, '2027-10-18');
  assert.equal(calJson.window.days, 14);
  assert.ok(calJson.cars.some((c) => c.carID === cars[0]!.carID));
  assert.ok(calJson.reservations.some((r) => r.reservationID === createdReservationId));
  assert.ok(calJson.summary.occupancyPercent > 0);
  assert.ok(Array.isArray(calJson.maintenance));

  // Branch-restricted staff user sees only their assigned branch even when querying another branch
  const otherBranch = branches.find((b) => b.branchID !== cars[0]!.branchID);
  if (otherBranch) {
    const branchStaffToken = jwt.sign(
      {
        tokenType: 'staff',
        userID: 2,
        username: 'branchmgr',
        email: 'branch@example.com',
        roleID: 2,
        roleName: 'Manager',
        branchID: otherBranch.branchID,
        branchName: 'OtherBranch',
        permissions: ['MANAGE_CARS'],
      } satisfies AuthUser,
      env.jwt.secret,
      { expiresIn: '5m' },
    );

    const scopedRes = await fetch(
      `${baseUrl}/fleet/cars/calendar?fromDate=${fromDate}&days=14&branchID=${cars[0].branchID}`,
      { headers: { Authorization: `Bearer ${branchStaffToken}` } },
    );
    assert.equal(scopedRes.status, 200);
    const scopedJson = (await scopedRes.json()) as { cars: Array<{ branchID: number }> };
    assert.equal(
      scopedJson.cars.every((c) => c.branchID === otherBranch.branchID),
      true,
    );
  }
});
