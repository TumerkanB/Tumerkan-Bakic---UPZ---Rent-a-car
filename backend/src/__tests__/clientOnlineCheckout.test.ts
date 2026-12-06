import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient } from '../middleware/auth.js';
import { payClientReservationSchema } from '../modules/clientAccount/clientAccount.schema.js';

test('online payment schema enforces positive amounts, online methods, and card metadata', () => {
  const okCard = payClientReservationSchema.parse({
    paymentType: 'Deposit',
    amount: '150.00',
    currencyCode: 'eur',
    method: 'Card',
    cardholderName: 'Test Driver',
    cardLast4: '4242',
  });
  assert.equal(okCard.currencyCode, 'EUR');
  assert.equal(okCard.amount, 150);

  assert.equal(
    payClientReservationSchema.safeParse({
      paymentType: 'Payment',
      amount: 0,
      method: 'Card',
    }).success,
    false,
  );
  assert.equal(
    payClientReservationSchema.safeParse({
      paymentType: 'Payment',
      amount: 50,
      method: 'Cash',
    }).success,
    false,
  );
  assert.equal(
    payClientReservationSchema.safeParse({
      paymentType: 'Deposit',
      amount: 50,
      method: 'Card',
      cardLast4: 'abcd',
    }).success,
    false,
  );
});

test('client online deposit and balance checkout enforces admin confirmation and balance bounds', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  let createdReservationId: number | null = null;

  t.after(async () => {
    if (createdReservationId !== null) {
      const [balRows] = await pool.query<(RowDataPacket & { paid: number; depositHeld: number })[]>(
        `SELECT paid, depositHeld FROM view_reservationbalance WHERE reservationID = ?`,
        [createdReservationId],
      );
      const held = Number(balRows[0]?.depositHeld ?? 0);
      const paid = Number(balRows[0]?.paid ?? 0);
      if (held > 0) {
        await pool
          .query('CALL sp_record_payment(?, ?, ?, ?, ?, @out_dref)', [
            createdReservationId,
            'DepositRefund',
            held,
            'Card',
            'Automated test teardown',
          ])
          .catch(() => undefined);
      }
      if (paid > 0) {
        await pool
          .query('CALL sp_record_payment(?, ?, ?, ?, ?, @out_pref)', [
            createdReservationId,
            'Refund',
            paid,
            'Card',
            'Automated test teardown',
          ])
          .catch(() => undefined);
      }
      await pool
        .query('CALL sp_cancel_reservation(?, ?)', [createdReservationId, 'Automated test cleanup'])
        .catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const startDate = '2027-08-10T10:00';
  const endDate = '2027-08-13T10:00';
  const startSql = '2027-08-10 10:00:00';
  const endSql = '2027-08-13 10:00:00';

  const [clients] = await pool.query<
    (RowDataPacket & { clientID: number; email: string; name: string; surname: string; username: string | null })[]
  >(
    `SELECT c.clientID, c.email, c.name, c.surname, c.username
     FROM client c
     WHERE c.isActive = 1
       AND fn_driver_check(c.clientID, ?, ?, 0) IS NULL
     ORDER BY c.clientID ASC LIMIT 2`,
    [startSql, endSql],
  );
  const [cars] = await pool.query<(RowDataPacket & { carID: number; depositAmount: number })[]>(
    `SELECT c.carID, cc.depositAmount
     FROM car c
     JOIN carcategory cc ON cc.categoryID = c.categoryID
     JOIN branch br ON br.branchID = c.branchID AND br.isActive = 1
     WHERE c.status = 'Available'
       AND cc.depositAmount > 0
       AND fn_is_car_available(c.carID, ?, ?, NULL) = 1
       AND fn_car_check(c.carID, ?) IS NULL
       AND fn_calculate_price(c.carID, ?, ?) IS NOT NULL
     ORDER BY c.carID ASC LIMIT 1`,
    [startSql, endSql, endSql, startSql, endSql],
  );
  const [admins] = await pool.query<(RowDataPacket & { userID: number })[]>(
    `SELECT u.userID
     FROM \`user\` u
     JOIN \`role\` r ON r.roleID = u.roleID
     WHERE u.isActive = 1 AND r.roleName = 'Admin'
     ORDER BY u.userID ASC LIMIT 1`,
  );

  assert.ok(clients[0] && clients[1], 'Expected at least 2 verified active clients');
  assert.ok(cars[0], 'Expected an available car with non-zero deposit');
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

  const otherToken = jwt.sign(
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

  const createRes = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ carID: cars[0].carID, startDate, endDate }),
  });
  assert.equal(createRes.status, 201);
  const { reservationID, estimatedTotal } = (await createRes.json()) as {
    reservationID: number;
    estimatedTotal: number;
  };
  createdReservationId = reservationID;
  const requiredDeposit = Number(cars[0].depositAmount);

  // 1. Unconfirmed Pending reservation rejects online payment
  const unconfirmedRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Deposit',
      amount: requiredDeposit,
      method: 'Card',
      cardLast4: '4242',
    }),
  });
  assert.equal(unconfirmedRes.status, 400);

  // Simulate admin confirmation
  await pool.execute(
    `UPDATE reservation SET confirmedAt = NOW(), confirmedByUserID = ? WHERE reservationID = ?`,
    [admins[0].userID, reservationID],
  );

  // 2. Different client cannot pay another client's booking
  const wrongClientRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Deposit',
      amount: requiredDeposit,
      method: 'Card',
      cardLast4: '4242',
    }),
  });
  assert.equal(wrongClientRes.status, 404);

  // 3. Owner pays security deposit online via Card
  const payDepositRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Deposit',
      amount: requiredDeposit,
      method: 'Card',
      cardholderName: `${clients[0].name} ${clients[0].surname}`,
      cardLast4: '4242',
    }),
  });
  assert.equal(payDepositRes.status, 201);
  const depositBody = (await payDepositRes.json()) as {
    payment: { receiptNumber: string; paymentType: string; method: string; reference: string };
    balanceSummary: { depositHeld: number; balance: number } | null;
  };
  assert.match(depositBody.payment.receiptNumber, /^REC-/);
  assert.equal(depositBody.payment.paymentType, 'Deposit');
  assert.match(depositBody.payment.reference, /^ONLINE-CARD-4242-/);
  assert.equal(Number(depositBody.balanceSummary?.depositHeld), requiredDeposit);

  // 4. Duplicate deposit is rejected because deposit is already held
  const dupDepositRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Deposit',
      amount: 10,
      method: 'Card',
      cardLast4: '4242',
    }),
  });
  assert.equal(dupDepositRes.status, 400);

  // 5. Partial rental balance payment via BankTransfer, then reject overpayment, then pay remainder
  const partialAmount = Math.round((estimatedTotal / 2) * 100) / 100;
  const remainderAmount = Math.round((estimatedTotal - partialAmount) * 100) / 100;

  const partialPayRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Payment',
      amount: partialAmount,
      method: 'BankTransfer',
      bankReference: 'SEPA-PARTIAL-1',
    }),
  });
  assert.equal(partialPayRes.status, 201);
  const partialBody = (await partialPayRes.json()) as {
    payment: { reference: string };
    balanceSummary: { balance: number; paymentStatus: string } | null;
  };
  assert.match(partialBody.payment.reference, /^ONLINE-SEPA-SEPA-PARTIAL-1$/);
  assert.equal(partialBody.balanceSummary?.paymentStatus, 'Partial');
  assert.equal(Number(partialBody.balanceSummary?.balance), remainderAmount);

  const overpayRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Payment',
      amount: remainderAmount + 5,
      method: 'Card',
      cardLast4: '4242',
    }),
  });
  assert.equal(overpayRes.status, 400);

  const finalPayRes = await fetch(`${baseUrl}/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentType: 'Payment',
      amount: remainderAmount,
      method: 'Card',
      cardLast4: '4242',
    }),
  });
  assert.equal(finalPayRes.status, 201);
  const finalBody = (await finalPayRes.json()) as {
    balanceSummary: { balance: number; paymentStatus: string } | null;
  };
  assert.equal(Number(finalBody.balanceSummary?.balance), 0);
  assert.equal(finalBody.balanceSummary?.paymentStatus, 'Paid');

  // 6. Client account overview exposes currencies & newly recorded payments
  const overviewRes = await fetch(`${baseUrl}/client/account`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(overviewRes.status, 200);
  const overview = (await overviewRes.json()) as {
    currencies: Array<{ currencyCode: string }>;
    payments: Array<{ reservationID: number; reference: string | null }>;
  };
  assert.ok(overview.currencies.some((c) => c.currencyCode === 'EUR'));
  assert.equal(
    overview.payments.filter((p) => p.reservationID === reservationID).length,
    3,
  );
});
