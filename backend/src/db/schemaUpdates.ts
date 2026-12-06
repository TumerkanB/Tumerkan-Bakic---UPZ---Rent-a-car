import type { RowDataPacket } from 'mysql2/promise';
import { env } from '../config/env.js';
import { pool } from './pool.js';

let initPromise: Promise<void> | null = null;

/**
 * Ensures additive tables/columns required for password resets, transactional email logs,
 * and client email notification preferences exist in the connected MySQL database.
 * Checks information_schema first so steady-state startups issue zero DDL statements.
 */
export function ensureAuthNotificationSchema(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const [existingTables] = await pool.query<RowDataPacket[]>(
        `SELECT TABLE_NAME AS tableName
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN ('passwordreset', 'emaillog')`,
        [env.db.database],
      );
      const tableSet = new Set(existingTables.map((r) => String(r.tableName).toLowerCase()));

      if (!tableSet.has('passwordreset')) {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS passwordreset (
            resetID INT AUTO_INCREMENT PRIMARY KEY,
            accountType ENUM('client', 'staff') NOT NULL,
            accountID INT NOT NULL,
            emailSnapshot VARCHAR(255) NOT NULL,
            tokenHash CHAR(64) NOT NULL,
            expiresAt DATETIME NOT NULL,
            usedAt DATETIME NULL,
            createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_pr_tokenHash (tokenHash),
            INDEX idx_pr_account (accountType, accountID),
            INDEX idx_pr_expires (expiresAt)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!tableSet.has('emaillog')) {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS emaillog (
            emailLogID BIGINT AUTO_INCREMENT PRIMARY KEY,
            recipientEmail VARCHAR(255) NOT NULL,
            recipientType ENUM('client', 'staff') NOT NULL DEFAULT 'client',
            recipientID INT NULL,
            eventType VARCHAR(64) NOT NULL,
            subject VARCHAR(255) NOT NULL,
            bodyText MEDIUMTEXT NOT NULL,
            bodyHtml MEDIUMTEXT NULL,
            deliveryStatus ENUM('sent', 'logged', 'skipped_opt_out', 'failed') NOT NULL,
            providerMessageId VARCHAR(255) NULL,
            errorMessage VARCHAR(500) NULL,
            relatedEntityType VARCHAR(32) NULL,
            relatedEntityID INT NULL,
            createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_el_recipient (recipientType, recipientID),
            INDEX idx_el_event (eventType),
            INDEX idx_el_created (createdAt)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      const [colRows] = await pool.query<RowDataPacket[]>(
        `SELECT COLUMN_NAME AS colName
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'client' AND COLUMN_NAME IN ('bookingEmails', 'notificationsReadAt')`,
        [env.db.database],
      );
      const colSet = new Set(colRows.map((r) => String(r.colName)));
      if (!colSet.has('bookingEmails')) {
        await pool.query(
          `ALTER TABLE \`client\` ADD COLUMN bookingEmails TINYINT(1) NOT NULL DEFAULT 1 AFTER isActive`,
        );
      }
      if (!colSet.has('notificationsReadAt')) {
        await pool.query(
          `ALTER TABLE \`client\` ADD COLUMN notificationsReadAt DATETIME NULL AFTER bookingEmails`,
        );
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
