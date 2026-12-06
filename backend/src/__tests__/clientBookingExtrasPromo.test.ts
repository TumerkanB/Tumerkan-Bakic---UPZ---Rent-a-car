import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient } from '../middleware/auth.js';
import {
  clientBookingQuoteSchema,
  createClientReservationSchema,
} from '../modules/clientAccount/clientAccount.schema.js';

test('client booking schemas normalize promo codes and validate extras', () => {
  const parsed = clientBookingQuoteSchema.parse({
    carID: '3',
    startDate: '2027-07-10T10:00',
    endDate: '2027-07-13T10:00',
    promoCode: '  summer25 ',
    extras: [{ extraID: '1', quantity: '2' }],
  });
  assert.equal(parsed.carID, 3);
  assert.equal(parsed.promoCode, 'SUMMER25');
  assert.deepEqual(parsed.extras, [{ extraID: 1, quantity: 2 }]);

  const emptyPromo = createClientReservationSchema.parse({
    carID: 3,
    startDate: '2027-07-10T10:00',
    endDate: '2027-07-13T10:00',
    promoCode: '   ',
  });
  assert.equal(emptyPromo.promoCode, undefined);

  assert.equal(
    createClientReservationSchema.safeParse({
      carID: 3,
      startDate: '2027-07-10T10:00',
      endDate: '2027-07-13T10:00',
      extras: [{ extraID: 1, quantity: 0 }],
    }).success,
    false,
  );
  assert.equal(
    createClientReservationSchema.safeParse({
      carID: 3,
      startDate: '2027-07-10T10:00',
      endDate: '2027-07-13T10:00',
      extras: [{ extraID: 1, quantity: 21 }],
    }).success,
    false,
  );
});

test('public catalog extras, live quote calculation, atomic promo/extra validation, and booking parity work end-to-end', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  let createdReservationId: number | null = null;
  let tempValidPromoId: number | null = null;
  let tempMinDaysPromoId: number | null = null;
  let tempSmallPromoId: number | null = null;
  let tempExtraId: number | null = null;

  t.after(async () => {
    if (createdReservationId !== null) {
      await pool
        .execute('DELETE FROM reservationcharge WHERE reservationID = ?', [createdReservationId])
        .catch(() => undefined);
      await pool
        .execute('DELETE FROM reservation WHERE reservationID = ?', [createdReservationId])
        .catch(() => undefined);
    }
    for (const promoId of [tempValidPromoId, tempMinDaysPromoId, tempSmallPromoId]) {
      if (promoId !== null) {
        await pool.execute('DELETE FROM promocode WHERE promoCodeID = ?', [promoId]).catch(() => undefined);
      }
    }
    if (tempExtraId !== null) {
      await pool.execute('DELETE FROM rentalextra WHERE extraID = ?', [tempExtraId]).catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const startDate = '2027-07-10T10:00';
  const endDate = '2027-07-13T10:00';
  const startSql = '2027-07-10 10:00:00';
  const endSql = '2027-07-13 10:00:00';

  const [cars] = await pool.query<(RowDataPacket & { carID: number; categoryID: number })[]>(
    `SELECT c.carID, c.categoryID
     FROM car c
     JOIN branch br ON br.branchID = c.branchID AND br.isActive = 1
     WHERE c.status = 'Available'
       AND fn_is_car_available(c.carID, ?, ?, NULL) = 1
       AND fn_car_check(c.carID, ?) IS NULL
       AND fn_calculate_price(c.carID, ?, ?) IS NOT NULL
     ORDER BY c.carID ASC LIMIT 1`,
    [startSql, endSql, endSql, startSql, endSql],
  );
  assert.ok(cars[0], 'Expected an available car with valid daily rates for 2027-07-10..13');
  const carID = cars[0].carID;

  const [clients] = await pool.query<
    (RowDataPacket & {
      clientID: number;
      email: string;
      name: string;
      surname: string;
      username: string | null;
      loyaltyPercent: number;
    })[]
  >(
    `SELECT c.clientID, c.email, c.name, c.surname, c.username,
            fn_loyalty_percent(c.clientID) AS loyaltyPercent
     FROM client c
     WHERE c.isActive = 1
       AND fn_driver_check(c.clientID, ?, ?, 0) IS NULL
     ORDER BY fn_loyalty_percent(c.clientID) DESC, c.clientID ASC
     LIMIT 1`,
    [startSql, endSql],
  );
  assert.ok(clients[0], 'Expected an active client eligible to rent with verified licence');
  const clientRow = clients[0];

  const token = jwt.sign(
    {
      tokenType: 'client',
      clientID: clientRow.clientID,
      username: clientRow.username ?? 'clienttest',
      email: clientRow.email,
      name: clientRow.name,
      surname: clientRow.surname,
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // Ensure an active rental extra exists (fallback to temporary one if none in DB)
  let [extrasRows] = await pool.query<(RowDataPacket & { extraID: number; extraName: string; pricingType: 'PerDay' | 'Flat'; unitPrice: number })[]>(
    `SELECT extraID, extraName, pricingType, unitPrice FROM rentalextra WHERE isActive = 1 ORDER BY extraID ASC LIMIT 1`,
  );
  if (!extrasRows[0]) {
    const [insExtra] = await pool.execute<ResultSetHeader>(
      `INSERT INTO rentalextra (extraName, pricingType, unitPrice, isActive) VALUES ('Test GPS Unit', 'PerDay', 7.50, 1)`,
    );
    tempExtraId = insExtra.insertId;
    [extrasRows] = await pool.query<(RowDataPacket & { extraID: number; extraName: string; pricingType: 'PerDay' | 'Flat'; unitPrice: number })[]>(
      `SELECT extraID, extraName, pricingType, unitPrice FROM rentalextra WHERE extraID = ?`,
      [tempExtraId],
    );
  }
  const activeExtra = extrasRows[0];
  assert.ok(activeExtra, 'Expected an active rental extra');

  // Insert deterministic test promo codes
  const suffix = Date.now().toString().slice(-6);
  const validCode = `UPZ50_${suffix}`;
  const minDaysCode = `MIN10_${suffix}`;
  const smallCode = `TINY_${suffix}`;

  const [p1] = await pool.execute<ResultSetHeader>(
    `INSERT INTO promocode (code, description, discountType, discountValue, validFrom, validTo, minDays, maxUses, categoryID, isActive)
     VALUES (?, 'Test 50% discount', 'Percent', 50.00, DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 2, 10, ?, 1)`,
    [validCode, cars[0].categoryID],
  );
  tempValidPromoId = p1.insertId;

  const [p2] = await pool.execute<ResultSetHeader>(
    `INSERT INTO promocode (code, description, discountType, discountValue, validFrom, validTo, minDays, maxUses, categoryID, isActive)
     VALUES (?, 'Min 10 days promo', 'Percent', 40.00, DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 10, NULL, NULL, 1)`,
    [minDaysCode],
  );
  tempMinDaysPromoId = p2.insertId;

  const [p3] = await pool.execute<ResultSetHeader>(
    `INSERT INTO promocode (code, description, discountType, discountValue, validFrom, validTo, minDays, maxUses, categoryID, isActive)
     VALUES (?, 'Tiny 0.01 EUR promo', 'Fixed', 0.01, DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 1, NULL, NULL, 1)`,
    [smallCode],
  );
  tempSmallPromoId = p3.insertId;

  // 1. Public extras and car detail include active rental extras
  const publicExtrasRes = await fetch(`${baseUrl}/public/extras`);
  assert.equal(publicExtrasRes.status, 200);
  const publicExtrasBody = (await publicExtrasRes.json()) as { items: Array<{ extraID: number }> };
  assert.ok(publicExtrasBody.items.some((e) => e.extraID === activeExtra.extraID));

  const carDetailRes = await fetch(
    `${baseUrl}/public/cars/${carID}?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
  );
  assert.equal(carDetailRes.status, 200);
  const carDetailBody = (await carDetailRes.json()) as {
    rentalExtras: Array<{ extraID: number }>;
    dropoffLocations: Array<{ dropoffLocationID: number }>;
  };
  assert.ok(Array.isArray(carDetailBody.rentalExtras));
  assert.ok(carDetailBody.rentalExtras.some((e) => e.extraID === activeExtra.extraID));
  const dropoffLocationID = carDetailBody.dropoffLocations[0]?.dropoffLocationID;

  // 2. Live quote endpoint rejects minDays-unmet promo softly inside `promo.error` while computing rental + extras
  const minDaysQuoteRes = await fetch(`${baseUrl}/client/account/reservations/quote`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      carID,
      startDate,
      endDate,
      dropoffLocationID,
      promoCode: minDaysCode,
      extras: [{ extraID: activeExtra.extraID, quantity: 2 }],
    }),
  });
  assert.equal(minDaysQuoteRes.status, 200);
  const minDaysQuote = (await minDaysQuoteRes.json()) as {
    rentalDays: number;
    baseRentalTotal: number;
    extrasTotal: number;
    promo: { applied: boolean; error: string | null } | null;
  };
  assert.equal(minDaysQuote.rentalDays, 3);
  const expectedUnit =
    activeExtra.pricingType === 'PerDay'
      ? Number(activeExtra.unitPrice) * 3
      : Number(activeExtra.unitPrice);
  assert.equal(minDaysQuote.extrasTotal, Math.round(expectedUnit * 2 * 100) / 100);
  assert.equal(minDaysQuote.promo?.applied, false);
  assert.match(minDaysQuote.promo?.error ?? '', /at least 10 rental day/i);

  // If the client already has loyalty discount > 0, TINY promo is rejected because loyalty beats it
  if (Number(clientRow.loyaltyPercent) > 0) {
    const loyalQuoteRes = await fetch(`${baseUrl}/client/account/reservations/quote`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        carID,
        startDate,
        endDate,
        dropoffLocationID,
        promoCode: smallCode,
      }),
    });
    assert.equal(loyalQuoteRes.status, 200);
    const loyalQuote = (await loyalQuoteRes.json()) as {
      appliedDiscountSource: string;
      promo: { applied: boolean; error: string | null } | null;
    };
    assert.equal(loyalQuote.promo?.applied, false);
    assert.equal(loyalQuote.appliedDiscountSource, 'Loyalty');
    assert.match(loyalQuote.promo?.error ?? '', /loyalty discount/i);
  }

  // 3. Valid promo quote calculation matches expected 50% off + extras
  const validQuoteRes = await fetch(`${baseUrl}/client/account/reservations/quote`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      carID,
      startDate,
      endDate,
      dropoffLocationID,
      promoCode: validCode.toLowerCase(),
      extras: [{ extraID: activeExtra.extraID, quantity: 2 }],
    }),
  });
  assert.equal(validQuoteRes.status, 200);
  const validQuote = (await validQuoteRes.json()) as {
    baseRentalTotal: number;
    appliedDiscountSource: string;
    appliedDiscountAmount: number;
    extrasTotal: number;
    estimatedTotal: number;
    promo: { applied: boolean; code: string; promoDiscountAmount: number } | null;
  };
  assert.equal(validQuote.promo?.applied, true);
  assert.equal(validQuote.promo?.code, validCode);
  assert.equal(validQuote.appliedDiscountSource, 'Promo');
  assert.equal(
    validQuote.appliedDiscountAmount,
    Math.round((validQuote.baseRentalTotal * 50) / 100 * 100) / 100,
  );

  // 4. Attempting to create a reservation with an invalid promo code MUST return 400 and leave NO orphan reservation
  const badCreateRes = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      carID,
      startDate,
      endDate,
      dropoffLocationID,
      promoCode: 'INVALID_PROMO_XYZ',
      extras: [{ extraID: activeExtra.extraID, quantity: 1 }],
    }),
  });
  assert.equal(badCreateRes.status, 400);

  const [orphanRows] = await pool.query<(RowDataPacket & { cnt: number })[]>(
    `SELECT COUNT(*) AS cnt
     FROM reservation
     WHERE clientID = ? AND carID = ? AND startDate = ?`,
    [clientRow.clientID, carID, startSql],
  );
  assert.equal(Number(orphanRows[0]?.cnt ?? 0), 0);

  // 5. Creating a reservation with valid promo code + extras applies both cleanly and matches DB totals
  const createRes = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      carID,
      startDate,
      endDate,
      dropoffLocationID,
      promoCode: validCode,
      extras: [{ extraID: activeExtra.extraID, quantity: 2 }],
    }),
  });
  assert.equal(createRes.status, 201);
  const createBody = (await createRes.json()) as {
    reservationID: number;
    estimatedTotal: number;
    appliedDiscountAmount: number;
    extrasTotal: number;
  };
  assert.ok(createBody.reservationID > 0);
  createdReservationId = createBody.reservationID;
  assert.equal(createBody.estimatedTotal, validQuote.estimatedTotal);
  assert.equal(createBody.appliedDiscountAmount, validQuote.appliedDiscountAmount);
  assert.equal(createBody.extrasTotal, validQuote.extrasTotal);

  const [dbResRows] = await pool.query<
    (RowDataPacket & { promoCodeID: number | null; discountAmount: number; totalDue: number })[]
  >(
    `SELECT r.promoCodeID, r.discountAmount, vb.totalDue
     FROM reservation r
     JOIN view_reservationbalance vb ON vb.reservationID = r.reservationID
     WHERE r.reservationID = ?`,
    [createdReservationId],
  );
  assert.equal(Number(dbResRows[0]?.promoCodeID), tempValidPromoId);
  assert.equal(Number(dbResRows[0]?.discountAmount), validQuote.appliedDiscountAmount);
  assert.equal(Number(dbResRows[0]?.totalDue), validQuote.estimatedTotal);

  const [chargeRows] = await pool.query<(RowDataPacket & { chargeType: string; quantity: number; amount: number })[]>(
    `SELECT chargeType, quantity, amount
     FROM reservationcharge
     WHERE reservationID = ? AND chargeType = 'Extra'`,
    [createdReservationId],
  );
  assert.equal(chargeRows.length, 1);
  assert.ok(chargeRows[0]);
  assert.equal(Number(chargeRows[0].quantity), 2);
  assert.equal(Number(chargeRows[0].amount), validQuote.extrasTotal);

  // 6. Dynamic public re-quote reflects live date conflicts (isAvailable: false) and clean re-quotes for new dates
  const overlapQuoteRes = await fetch(`${baseUrl}/public/cars/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      carID,
      startDate,
      endDate,
      dropoffLocationID,
      extras: [{ extraID: activeExtra.extraID, quantity: 1 }],
    }),
  });
  assert.equal(overlapQuoteRes.status, 200);
  const overlapQuote = (await overlapQuoteRes.json()) as {
    isAvailable: boolean;
    unavailableReason: string | null;
    dailyRate: number | null;
    rentalDays: number;
  };
  assert.equal(overlapQuote.isAvailable, false);
  assert.match(overlapQuote.unavailableReason ?? '', /already reserved/i);
  assert.ok(overlapQuote.dailyRate !== null && overlapQuote.dailyRate > 0);
  assert.equal(overlapQuote.rentalDays, 3);

  const overlapDetailRes = await fetch(
    `${baseUrl}/public/cars/${carID}?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
  );
  assert.equal(overlapDetailRes.status, 200);
  const overlapDetailBody = (await overlapDetailRes.json()) as { car: { isExactAvailable: number } };
  assert.equal(Number(overlapDetailBody.car.isExactAvailable), 0);

  // Check shifting to 4 available days dynamically increases rentalDays & baseRentalTotal
  const laterQuoteRes = await fetch(`${baseUrl}/public/cars/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      carID,
      startDate: '2027-07-20T10:00',
      endDate: '2027-07-24T10:00',
      dropoffLocationID,
    }),
  });
  assert.equal(laterQuoteRes.status, 200);
  const laterQuote = (await laterQuoteRes.json()) as {
    isAvailable: boolean;
    rentalDays: number;
    baseRentalTotal: number;
  };
  assert.equal(laterQuote.isAvailable, true);
  assert.equal(laterQuote.rentalDays, 4);
  assert.ok(laterQuote.baseRentalTotal > validQuote.baseRentalTotal);
});
