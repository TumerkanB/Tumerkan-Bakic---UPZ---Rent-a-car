import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
import { forgotPasswordSchema, resetPasswordSchema } from '../modules/auth/auth.schema.js';
import { updateClientPreferencesSchema } from '../modules/clientAccount/clientAccount.schema.js';

function extractResetToken(bodyText: string): string {
  const match = bodyText.match(/\/reset-password\?token=([A-Za-z0-9%_-]+)/);
  assert.ok(match?.[1], `Expected reset link token in email body:\n${bodyText}`);
  return decodeURIComponent(match[1]);
}

test('password reset and client preferences Zod schemas validate inputs cleanly', () => {
  assert.equal(forgotPasswordSchema.safeParse({ email: 'not-an-email' }).success, false);
  assert.equal(forgotPasswordSchema.parse({ email: ' user@example.com ' }).email, 'user@example.com');
  assert.equal(resetPasswordSchema.safeParse({ token: 'abc', newPassword: 'short' }).success, false);
  assert.equal(
    resetPasswordSchema.parse({ token: 'abc', newPassword: 'StrongPassword123' }).newPassword,
    'StrongPassword123',
  );
  assert.equal(updateClientPreferencesSchema.parse({ bookingEmails: false }).bookingEmails, false);
  assert.equal(updateClientPreferencesSchema.safeParse({ bookingEmails: 'yes' }).success, false);
});

test('HTTP integration: client & staff password resets, email preferences, and transactional emails', async (t) => {
  await ensureAuthNotificationSchema();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const clientEmail = `reset_client_${suffix}@rentacar.test`;
  const clientUsername = `reset_cl_${suffix}`;
  const staffEmail = `reset_staff_${suffix}@rentacar.test`;
  const staffUsername = `reset_st_${suffix}`;

  let tempClientId: number | null = null;
  let tempStaffId: number | null = null;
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
      await pool
        .execute("DELETE FROM passwordreset WHERE accountType = 'client' AND accountID = ?", [tempClientId])
        .catch(() => undefined);
      await pool.execute('DELETE FROM client WHERE clientID = ?', [tempClientId]).catch(() => undefined);
    }
    if (tempStaffId !== null) {
      await pool
        .execute("DELETE FROM emaillog WHERE recipientType = 'staff' AND recipientID = ?", [tempStaffId])
        .catch(() => undefined);
      await pool
        .execute("DELETE FROM passwordreset WHERE accountType = 'staff' AND accountID = ?", [tempStaffId])
        .catch(() => undefined);
      await pool.execute('DELETE FROM `user` WHERE userID = ?', [tempStaffId]).catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  const [roleRows] = await pool.query<(RowDataPacket & { roleID: number })[]>(
    `SELECT roleID FROM \`role\` WHERE roleName = 'Admin' LIMIT 1`,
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

  assert.ok(roleRows[0], 'Expected Admin role');
  assert.ok(countryRows[0], 'Expected at least one country');
  assert.ok(carRows[0], 'Expected an available priced car');

  const initialPassword = 'InitialPassword!123';
  const initialHash = await bcrypt.hash(initialPassword, 10);

  const [clInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO \`client\` (name, surname, email, username, password, dateOfBirth, isActive, bookingEmails)
     VALUES (?, ?, ?, ?, ?, '1990-05-15', 1, 1)`,
    ['Reset', 'Client', clientEmail, clientUsername, initialHash],
  );
  tempClientId = clInsert.insertId;

  const [stInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO \`user\` (username, password, email, roleID, isActive)
     VALUES (?, ?, ?, ?, 1)`,
    [staffUsername, initialHash, staffEmail, roleRows[0].roleID],
  );
  tempStaffId = stInsert.insertId;

  const adminToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: tempStaffId,
      username: staffUsername,
      email: staffEmail,
      roleID: roleRows[0].roleID,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_RESERVATIONS', 'MANAGE_CLIENTS', 'VIEW_REPORTS'],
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
      name: 'Reset',
      surname: 'Client',
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  // 1. Unknown email must still return uniform 200 without creating reset rows
  const unknownForgotRes = await fetch(`${baseUrl}/client/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `nobody_${suffix}@rentacar.test` }),
  });
  assert.equal(unknownForgotRes.status, 200);
  const unknownBody = (await unknownForgotRes.json()) as { message: string };
  assert.match(unknownBody.message, /If an active account matches/);

  // 2. Client forgot password -> validates hashed storage, reset link email, and single-use reset
  const clForgotRes = await fetch(`${baseUrl}/client/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: clientEmail }),
  });
  assert.equal(clForgotRes.status, 200);

  const [clMailRows] = await pool.query<(RowDataPacket & { bodyText: string; eventType: string })[]>(
    `SELECT eventType, bodyText
     FROM emaillog
     WHERE recipientType = 'client' AND recipientID = ? AND eventType = 'password_reset'
     ORDER BY emailLogID DESC LIMIT 1`,
    [tempClientId],
  );
  assert.ok(clMailRows[0]);
  const clientResetToken = extractResetToken(clMailRows[0].bodyText);

  const expectedDigest = crypto.createHash('sha256').update(clientResetToken).digest('hex');
  const [prRows] = await pool.query<(RowDataPacket & { tokenHash: string; usedAt: Date | null })[]>(
    `SELECT tokenHash, usedAt FROM passwordreset WHERE accountType = 'client' AND accountID = ? LIMIT 1`,
    [tempClientId],
  );
  assert.equal(prRows[0]?.tokenHash, expectedDigest);
  assert.equal(prRows[0]?.usedAt, null);

  const validateOkRes = await fetch(
    `${baseUrl}/client/auth/reset-password/validate?token=${encodeURIComponent(clientResetToken)}`,
  );
  assert.equal(validateOkRes.status, 200);
  assert.equal(((await validateOkRes.json()) as { valid: boolean }).valid, true);

  const nextClientPw = 'NewClientPassword!99';
  const clResetRes = await fetch(`${baseUrl}/client/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: clientResetToken, newPassword: nextClientPw }),
  });
  assert.equal(clResetRes.status, 200);

  // Token cannot be reused
  const reuseRes = await fetch(`${baseUrl}/client/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: clientResetToken, newPassword: 'AnotherPassword!88' }),
  });
  assert.equal(reuseRes.status, 400);

  // Old password rejected, new password works
  const oldClLogin = await fetch(`${baseUrl}/client/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: clientUsername, password: initialPassword }),
  });
  assert.equal(oldClLogin.status, 401);

  const newClLogin = await fetch(`${baseUrl}/client/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: clientUsername, password: nextClientPw }),
  });
  assert.equal(newClLogin.status, 200);

  // 3. Staff forgot password + expiry test + successful reset
  const stForgotRes = await fetch(`${baseUrl}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: staffEmail }),
  });
  assert.equal(stForgotRes.status, 200);

  const [stMailRows] = await pool.query<(RowDataPacket & { bodyText: string })[]>(
    `SELECT bodyText
     FROM emaillog
     WHERE recipientType = 'staff' AND recipientID = ? AND eventType = 'password_reset'
     ORDER BY emailLogID DESC LIMIT 1`,
    [tempStaffId],
  );
  assert.ok(stMailRows[0]);
  const staffResetToken = extractResetToken(stMailRows[0].bodyText);

  // Force expiry briefly to verify expiry rejection cleanly
  await pool.execute(
    `UPDATE passwordreset SET expiresAt = DATE_SUB(NOW(), INTERVAL 5 MINUTE)
     WHERE accountType = 'staff' AND accountID = ?`,
    [tempStaffId],
  );
  const expiredValidate = await fetch(
    `${baseUrl}/auth/reset-password/validate?token=${encodeURIComponent(staffResetToken)}`,
  );
  assert.equal(((await expiredValidate.json()) as { valid: boolean }).valid, false);
  const expiredReset = await fetch(`${baseUrl}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: staffResetToken, newPassword: 'StaffNewPassword!99' }),
  });
  assert.equal(expiredReset.status, 400);

  // Restore valid expiry and complete staff reset
  await pool.execute(
    `UPDATE passwordreset SET expiresAt = DATE_ADD(NOW(), INTERVAL 25 MINUTE)
     WHERE accountType = 'staff' AND accountID = ?`,
    [tempStaffId],
  );
  const staffResetOk = await fetch(`${baseUrl}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: staffResetToken, newPassword: 'StaffNewPassword!99' }),
  });
  assert.equal(staffResetOk.status, 200);

  const newStaffLogin = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: staffUsername, password: 'StaffNewPassword!99' }),
  });
  assert.equal(newStaffLogin.status, 200);

  // 4. Verify driving licence FIRST (also tests verification_approved email), then create/confirm/decline bookings
  const [dlInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO verification (clientID, documentID, documentCountryID, documentType, issueDate, expiryDate, isVerified)
     VALUES (?, ?, ?, 'DrivingLicence', '2018-01-01', '2035-01-01', 0)`,
    [tempClientId, `DL-TEST-${suffix}`, countryRows[0].countryID],
  );
  const dlVerificationId = dlInsert.insertId;
  createdVerificationIds.push(dlVerificationId);

  const approveVerRes = await fetch(`${baseUrl}/clients/documents/${dlVerificationId}/approve`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(approveVerRes.status, 200);

  const baseTimeMs = Date.now() + 120 * 24 * 60 * 60 * 1000;
  const start1 = new Date(baseTimeMs);
  start1.setUTCHours(10, 0, 0, 0);
  const end1 = new Date(start1.getTime() + 3 * 24 * 60 * 60 * 1000);
  const dcStart = new Date(start1.getTime() + 24 * 60 * 60 * 1000);
  const dcEnd = new Date(end1.getTime() + 24 * 60 * 60 * 1000);

  const resCreate1 = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientToken}`,
    },
    body: JSON.stringify({
      carID: carRows[0].carID,
      startDate: start1.toISOString().slice(0, 19),
      endDate: end1.toISOString().slice(0, 19),
    }),
  });
  assert.equal(resCreate1.status, 201, await resCreate1.clone().text());
  const res1Json = (await resCreate1.json()) as { reservationID: number };
  createdReservationIds.push(res1Json.reservationID);

  // Client requests date change; admin approves -> notification queued
  const dcReqRes = await fetch(`${baseUrl}/client/account/reservations/${res1Json.reservationID}/date-change`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientToken}`,
    },
    body: JSON.stringify({
      startDate: dcStart.toISOString().slice(0, 19),
      endDate: dcEnd.toISOString().slice(0, 19),
      reason: 'Flight rescheduled',
    }),
  });
  assert.equal(dcReqRes.status, 200, await dcReqRes.clone().text());

  const dcApproveRes = await fetch(`${baseUrl}/reservations/${res1Json.reservationID}/date-change/approve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ note: 'Schedule updated cleanly' }),
  });
  assert.equal(dcApproveRes.status, 200);

  // Admin confirms reservation -> reservation_confirmed email logged
  const confirmRes = await fetch(`${baseUrl}/reservations/${res1Json.reservationID}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(confirmRes.status, 200);

  // Second reservation to verify decline email
  const start2 = new Date(start1.getTime() + 10 * 24 * 60 * 60 * 1000);
  const end2 = new Date(start2.getTime() + 2 * 24 * 60 * 60 * 1000);
  const resCreate2 = await fetch(`${baseUrl}/client/account/reservations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientToken}`,
    },
    body: JSON.stringify({
      carID: carRows[0].carID,
      startDate: start2.toISOString().slice(0, 19),
      endDate: end2.toISOString().slice(0, 19),
    }),
  });
  assert.equal(resCreate2.status, 201, await resCreate2.clone().text());
  const res2Json = (await resCreate2.json()) as { reservationID: number };
  createdReservationIds.push(res2Json.reservationID);

  const declineRes = await fetch(`${baseUrl}/reservations/${res2Json.reservationID}/decline`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ reason: 'Scheduled inspection overlap' }),
  });
  assert.equal(declineRes.status, 200);

  // Client opts out of booking/verification emails, then Passport verification rejection logs skipped_opt_out
  const [ppInsert] = await pool.execute<ResultSetHeader>(
    `INSERT INTO verification (clientID, documentID, documentCountryID, documentType, isVerified)
     VALUES (?, ?, ?, 'Passport', 0)`,
    [tempClientId, `PP-TEST-${suffix}`, countryRows[0].countryID],
  );
  const ppVerificationId = ppInsert.insertId;
  createdVerificationIds.push(ppVerificationId);

  const prefRes = await fetch(`${baseUrl}/client/account/preferences`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientToken}`,
    },
    body: JSON.stringify({ bookingEmails: false }),
  });
  assert.equal(prefRes.status, 200);

  const rejectVerRes = await fetch(`${baseUrl}/clients/documents/${ppVerificationId}/reject`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ reason: 'Blurry photo edges' }),
  });
  assert.equal(rejectVerRes.status, 200);

  // Verify email log contents via Admin API
  const emailLogsRes = await fetch(
    `${baseUrl}/admin/email-logs?page=1&pageSize=50&q=${encodeURIComponent(clientEmail)}`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(emailLogsRes.status, 200);
  const emailLogsJson = (await emailLogsRes.json()) as {
    data: Array<{ eventType: string; deliveryStatus: string }>;
  };

  const events = new Map(emailLogsJson.data.map((row) => [row.eventType, row.deliveryStatus]));
  assert.equal(events.get('password_reset'), 'logged');
  assert.equal(events.get('reservation_created'), 'logged');
  assert.equal(events.get('date_change_approved'), 'logged');
  assert.equal(events.get('reservation_confirmed'), 'logged');
  assert.equal(events.get('reservation_declined'), 'logged');
  assert.equal(events.get('verification_approved'), 'logged');
  assert.equal(events.get('verification_rejected'), 'skipped_opt_out');

  // Security password reset email must still log even with bookingEmails = false
  const clForgotOptOutRes = await fetch(`${baseUrl}/client/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: clientEmail }),
  });
  assert.equal(clForgotOptOutRes.status, 200);
  const [secMailRows] = await pool.query<(RowDataPacket & { deliveryStatus: string })[]>(
    `SELECT deliveryStatus
     FROM emaillog
     WHERE recipientType = 'client' AND recipientID = ? AND eventType = 'password_reset'
     ORDER BY emailLogID DESC LIMIT 1`,
    [tempClientId],
  );
  assert.equal(secMailRows[0]?.deliveryStatus, 'logged');
});
