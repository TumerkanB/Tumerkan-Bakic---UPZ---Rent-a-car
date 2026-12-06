import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2/promise';
import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../db/pool.js';
import { ensureAuthNotificationSchema } from '../../db/schemaUpdates.js';
import { BadRequestError } from '../../errors/AppError.js';
import { sendPasswordResetEmail, type EmailRecipientType } from '../notifications/email.service.js';

const RESET_TOKEN_TTL_MINUTES = 30;

interface AccountLookupRow extends RowDataPacket {
  accountID: number;
  email: string;
  displayName: string;
  isActive: number;
}

interface ResetTokenRow extends RowDataPacket {
  resetID: number;
  accountType: EmailRecipientType;
  accountID: number;
  isExpired: number;
  usedAt: Date | null;
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function findActiveAccountByEmail(
  accountType: EmailRecipientType,
  email: string,
): Promise<AccountLookupRow | null> {
  if (accountType === 'client') {
    const [rows] = await pool.query<AccountLookupRow[]>(
      `SELECT clientID AS accountID, email, CONCAT(name, ' ', surname) AS displayName, isActive
       FROM \`client\`
       WHERE LOWER(email) = LOWER(?) AND isActive = 1
       ORDER BY clientID ASC
       LIMIT 1`,
      [email.trim()],
    );
    return rows[0] ?? null;
  }

  const [rows] = await pool.query<AccountLookupRow[]>(
    `SELECT userID AS accountID, email, username AS displayName, isActive
     FROM \`user\`
     WHERE LOWER(email) = LOWER(?) AND isActive = 1
     ORDER BY userID ASC
     LIMIT 1`,
    [email.trim()],
  );
  return rows[0] ?? null;
}

/**
 * Generates a single-use cryptographic password reset token, stores only its SHA-256 digest
 * with a 30-minute expiry, invalidates prior unused tokens, and emails a portal reset link.
 * Always returns the same uniform response regardless of whether the email exists.
 */
export async function requestPasswordReset(
  accountType: EmailRecipientType,
  email: string,
): Promise<{ message: string }> {
  await ensureAuthNotificationSchema();

  const account = await findActiveAccountByEmail(accountType, email);
  if (account) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);

    await withTransaction(null, async (conn) => {
      await conn.query(
        `UPDATE passwordreset
         SET usedAt = NOW()
         WHERE accountType = ? AND accountID = ? AND usedAt IS NULL`,
        [accountType, account.accountID],
      );

      await conn.query(
        `INSERT INTO passwordreset (accountType, accountID, emailSnapshot, tokenHash, expiresAt)
         VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [accountType, account.accountID, account.email, tokenHash, RESET_TOKEN_TTL_MINUTES],
      );
    });

    const portalBase = accountType === 'staff' ? env.portals.businessUrl : env.portals.clientUrl;
    const resetUrl = `${portalBase}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await sendPasswordResetEmail({
      accountType,
      accountID: account.accountID,
      recipientEmail: account.email,
      displayName: account.displayName,
      resetUrl,
      expiresMinutes: RESET_TOKEN_TTL_MINUTES,
    });
  }

  return {
    message: 'If an active account matches that email address, password reset instructions have been sent.',
  };
}

/**
 * Non-destructively checks whether a reset token is valid and unexpired so the reset form
 * can give immediate feedback before submission.
 */
export async function validatePasswordResetToken(
  accountType: EmailRecipientType,
  rawToken: string,
): Promise<{ valid: boolean; reason?: string }> {
  await ensureAuthNotificationSchema();
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Reset token is missing' };
  }

  const tokenHash = hashResetToken(trimmed);
  const [rows] = await pool.query<ResetTokenRow[]>(
    `SELECT resetID, accountType, accountID, usedAt, (expiresAt <= NOW()) AS isExpired
     FROM passwordreset
     WHERE tokenHash = ? AND accountType = ?
     LIMIT 1`,
    [tokenHash, accountType],
  );
  const row = rows[0];
  if (!row) {
    return { valid: false, reason: 'Invalid or expired password reset link' };
  }
  if (row.usedAt) {
    return { valid: false, reason: 'This password reset link has already been used' };
  }
  if (Number(row.isExpired) === 1) {
    return { valid: false, reason: 'This password reset link has expired. Please request a new one' };
  }
  return { valid: true };
}

/**
 * Validates and consumes a single-use password reset token inside a transaction,
 * updates the bcrypt password hash, and clears any failed-login lockout state.
 */
export async function resetPasswordWithToken(
  accountType: EmailRecipientType,
  rawToken: string,
  newPassword: string,
): Promise<{ ok: true; message: string }> {
  await ensureAuthNotificationSchema();
  const trimmed = rawToken.trim();
  if (!trimmed) {
    throw new BadRequestError('Invalid or expired password reset link');
  }

  const tokenHash = hashResetToken(trimmed);
  const passwordHash = await bcrypt.hash(newPassword, 12);

  await withTransaction(null, async (conn) => {
    const [rows] = await conn.query<ResetTokenRow[]>(
      `SELECT resetID, accountType, accountID, usedAt, (expiresAt <= NOW()) AS isExpired
       FROM passwordreset
       WHERE tokenHash = ? AND accountType = ?
       FOR UPDATE`,
      [tokenHash, accountType],
    );
    const row = rows[0];
    if (!row || row.usedAt || Number(row.isExpired) === 1) {
      throw new BadRequestError('Invalid or expired password reset link');
    }

    if (accountType === 'client') {
      const [clRows] = await conn.query<RowDataPacket[]>(
        `SELECT isActive FROM \`client\` WHERE clientID = ? FOR UPDATE`,
        [row.accountID],
      );
      if (!clRows[0] || Number(clRows[0].isActive) !== 1) {
        throw new BadRequestError('Client account is inactive or unavailable');
      }
      await conn.query(
        `UPDATE \`client\`
         SET password = ?, failedLoginCount = 0, lastFailedLoginAt = NULL, lockedUntil = NULL
         WHERE clientID = ?`,
        [passwordHash, row.accountID],
      );
    } else {
      const [uRows] = await conn.query<RowDataPacket[]>(
        `SELECT isActive FROM \`user\` WHERE userID = ? FOR UPDATE`,
        [row.accountID],
      );
      if (!uRows[0] || Number(uRows[0].isActive) !== 1) {
        throw new BadRequestError('Staff account is inactive or unavailable');
      }
      await conn.query(
        `UPDATE \`user\`
         SET password = ?, failedLoginCount = 0, lastFailedLoginAt = NULL, lockedUntil = NULL
         WHERE userID = ?`,
        [passwordHash, row.accountID],
      );
    }

    await conn.query(
      `UPDATE passwordreset
       SET usedAt = NOW()
       WHERE accountType = ? AND accountID = ? AND usedAt IS NULL`,
      [accountType, row.accountID],
    );
  });

  return {
    ok: true,
    message: 'Your password has been reset. You can now sign in with your new password.',
  };
}
