import bcrypt from 'bcryptjs';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withDbSession, withTransaction } from '../../db/pool.js';
import { NotFoundError } from '../../errors/AppError.js';

export async function listSettings() {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT settingKey, settingValue, description FROM setting ORDER BY settingKey ASC',
  );
  return rows;
}

export async function updateSetting(
  userId: number,
  key: string,
  input: { settingValue: number; description?: string | null },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE setting SET settingValue = ?, description = COALESCE(?, description) WHERE settingKey = ?',
      [input.settingValue.toFixed(2), input.description ?? null, key],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Setting not found');
  });
}

export async function listTaxRules() {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT appliesTo, taxName, ratePercent FROM taxrule ORDER BY appliesTo ASC',
  );
  return rows;
}

export async function updateTaxRule(
  userId: number,
  appliesTo: string,
  input: { taxName: string; ratePercent: number },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE taxrule SET taxName = ?, ratePercent = ? WHERE appliesTo = ?',
      [input.taxName, input.ratePercent.toFixed(2), appliesTo],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Tax rule not found');
  });
}

export async function listCurrencies() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT currencyCode, currencyName, exchangeRateToBase, isBase, isActive
     FROM currency
     ORDER BY isBase DESC, currencyCode ASC`,
  );
  return rows;
}

export async function createCurrency(
  userId: number,
  input: { currencyCode: string; currencyName: string; exchangeRateToBase: number; isBase: boolean; isActive: boolean },
) {
  return withDbSession(userId, async (conn) => {
    await conn.query(
      `INSERT INTO currency (currencyCode, currencyName, exchangeRateToBase, isBase, isActive)
       VALUES (?, ?, ?, ?, ?)`,
      [
        input.currencyCode,
        input.currencyName,
        input.isBase ? '1.000000' : input.exchangeRateToBase.toFixed(6),
        input.isBase ? 1 : 0,
        input.isActive ? 1 : 0,
      ],
    );
  });
}

export async function updateCurrency(
  userId: number,
  code: string,
  input: { currencyName: string; exchangeRateToBase: number; isBase: boolean; isActive: boolean },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      `UPDATE currency
       SET currencyName = ?, exchangeRateToBase = ?, isBase = ?, isActive = ?
       WHERE currencyCode = ?`,
      [
        input.currencyName,
        input.isBase ? '1.000000' : input.exchangeRateToBase.toFixed(6),
        input.isBase ? 1 : 0,
        input.isActive ? 1 : 0,
        code,
      ],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Currency not found');
  });
}

export async function toggleCurrency(userId: number, code: string) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE currency SET isActive = NOT isActive WHERE currencyCode = ?',
      [code],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Currency not found');
  });
}

export async function deleteCurrency(userId: number, code: string) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>('DELETE FROM currency WHERE currencyCode = ?', [code]);
    if (res.affectedRows === 0) throw new NotFoundError('Currency not found');
  });
}

export async function listUsers(query: {
  page: number;
  pageSize: number;
  q?: string;
  roleID?: number;
  isActive?: string;
}) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.q) {
    where.push('(u.username LIKE ? OR u.email LIKE ?)');
    params.push(`%${query.q}%`, `%${query.q}%`);
  }
  if (query.roleID) {
    where.push('u.roleID = ?');
    params.push(query.roleID);
  }
  if (query.isActive !== undefined) {
    where.push('u.isActive = ?');
    params.push(Number(query.isActive));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.pageSize;

  const [[countRow]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM user u ${whereSql}`,
    params,
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.userID, u.username, u.email, u.roleID, r.roleName, u.branchID, b.branchName,
            u.isActive, u.failedLoginCount,
            DATE_FORMAT(u.lockedUntil, '%Y-%m-%d %H:%i:%s') AS lockedUntil,
            DATE_FORMAT(u.lastLoginAt, '%Y-%m-%d %H:%i:%s') AS lastLoginAt,
            DATE_FORMAT(u.createdAt, '%Y-%m-%d %H:%i:%s') AS createdAt
     FROM user u
     JOIN role r ON r.roleID = u.roleID
     LEFT JOIN branch b ON b.branchID = u.branchID
     ${whereSql}
     ORDER BY u.userID ASC
     LIMIT ? OFFSET ?`,
    [...params, query.pageSize, offset],
  );
  return {
    data: rows,
    pagination: { page: query.page, pageSize: query.pageSize, total: Number(countRow?.total ?? 0) },
  };
}

export async function createUser(
  actorUserId: number,
  input: {
    username: string;
    email: string;
    password: string;
    roleID: number;
    branchID?: number | null;
    isActive: boolean;
  },
) {
  const hash = await bcrypt.hash(input.password, 10);
  return withDbSession(actorUserId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO user (username, password, email, roleID, branchID, isActive)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [input.username, hash, input.email, input.roleID, input.branchID ?? null, input.isActive ? 1 : 0],
    );
    return { userID: res.insertId };
  });
}

export async function updateUser(
  actorUserId: number,
  targetUserId: number,
  input: {
    username: string;
    email: string;
    roleID: number;
    branchID?: number | null;
    isActive: boolean;
  },
) {
  return withDbSession(actorUserId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      `UPDATE user
       SET username = ?, email = ?, roleID = ?, branchID = ?, isActive = ?
       WHERE userID = ?`,
      [input.username, input.email, input.roleID, input.branchID ?? null, input.isActive ? 1 : 0, targetUserId],
    );
    if (res.affectedRows === 0) throw new NotFoundError('User not found');
  });
}

export async function resetUserPassword(actorUserId: number, targetUserId: number, password: string) {
  const hash = await bcrypt.hash(password, 10);
  return withDbSession(actorUserId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>('UPDATE user SET password = ? WHERE userID = ?', [
      hash,
      targetUserId,
    ]);
    if (res.affectedRows === 0) throw new NotFoundError('User not found');
  });
}

export async function unlockUser(actorUserId: number, targetUserId: number) {
  return withDbSession(actorUserId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE user SET failedLoginCount = 0, lastFailedLoginAt = NULL, lockedUntil = NULL WHERE userID = ?',
      [targetUserId],
    );
    if (res.affectedRows === 0) throw new NotFoundError('User not found');
  });
}

export async function getRolesAndPermissions() {
  const [roles] = await pool.query<RowDataPacket[]>('SELECT roleID, roleName FROM role ORDER BY roleID ASC');
  const [permissions] = await pool.query<RowDataPacket[]>(
    'SELECT permissionID, permissionName FROM permission ORDER BY permissionName ASC',
  );
  const [mappings] = await pool.query<RowDataPacket[]>(
    'SELECT roleID, permissionID FROM rolepermission ORDER BY roleID ASC, permissionID ASC',
  );
  return { roles, permissions, mappings };
}

export async function updateRolePermissions(actorUserId: number, roleID: number, permissionIDs: number[]) {
  return withTransaction(actorUserId, async (conn) => {
    const [[roleRow]] = await conn.query<RowDataPacket[]>('SELECT roleID, roleName FROM role WHERE roleID = ?', [
      roleID,
    ]);
    if (!roleRow) throw new NotFoundError('Role not found');

    await conn.query('DELETE FROM rolepermission WHERE roleID = ?', [roleID]);
    if (permissionIDs.length > 0) {
      const uniqueIds = [...new Set(permissionIDs)];
      const values = uniqueIds.map((pid) => [roleID, pid]);
      await conn.query('INSERT INTO rolepermission (roleID, permissionID) VALUES ?', [values]);
    }
  });
}

export async function listCarPriceAuditLogs(query: { page: number; pageSize: number; q?: string }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.q) {
    where.push('(c.licensePlate LIKE ? OR m.modelName LIKE ? OR b.brandName LIKE ? OR u.username LIKE ?)');
    params.push(`%${query.q}%`, `%${query.q}%`, `%${query.q}%`, `%${query.q}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.pageSize;

  const [[countRow]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
     FROM priceauditlog pal
     LEFT JOIN car c ON c.carID = pal.carID
     LEFT JOIN model m ON m.modelID = c.modelID
     LEFT JOIN brand b ON b.brandID = m.brandID
     LEFT JOIN user u ON u.userID = pal.changedByUserID
     ${whereSql}`,
    params,
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT pal.auditID, pal.carID, c.licensePlate, b.brandName, m.modelName,
            pal.oldDailyRate, pal.newDailyRate, pal.actionType,
            DATE_FORMAT(pal.changedAt, '%Y-%m-%d %H:%i:%s') AS changedAt,
            pal.changedBy, pal.changedByUserID, u.username AS changedByUsername
     FROM priceauditlog pal
     LEFT JOIN car c ON c.carID = pal.carID
     LEFT JOIN model m ON m.modelID = c.modelID
     LEFT JOIN brand b ON b.brandID = m.brandID
     LEFT JOIN user u ON u.userID = pal.changedByUserID
     ${whereSql}
     ORDER BY pal.changedAt DESC, pal.auditID DESC
     LIMIT ? OFFSET ?`,
    [...params, query.pageSize, offset],
  );
  return {
    data: rows,
    pagination: { page: query.page, pageSize: query.pageSize, total: Number(countRow?.total ?? 0) },
  };
}

export async function listCategoryPriceAuditLogs(query: { page: number; pageSize: number; q?: string }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.q) {
    where.push('(cc.categoryName LIKE ? OR u.username LIKE ?)');
    params.push(`%${query.q}%`, `%${query.q}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.pageSize;

  const [[countRow]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
     FROM categorypriceauditlog cpal
     LEFT JOIN carcategory cc ON cc.categoryID = cpal.categoryID
     LEFT JOIN user u ON u.userID = cpal.changedByUserID
     ${whereSql}`,
    params,
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT cpal.auditID, cpal.categoryID, cc.categoryName,
            cpal.oldDailyRate, cpal.newDailyRate, cpal.actionType,
            DATE_FORMAT(cpal.changedAt, '%Y-%m-%d %H:%i:%s') AS changedAt,
            cpal.changedBy, cpal.changedByUserID, u.username AS changedByUsername
     FROM categorypriceauditlog cpal
     LEFT JOIN carcategory cc ON cc.categoryID = cpal.categoryID
     LEFT JOIN user u ON u.userID = cpal.changedByUserID
     ${whereSql}
     ORDER BY cpal.changedAt DESC, cpal.auditID DESC
     LIMIT ? OFFSET ?`,
    [...params, query.pageSize, offset],
  );
  return {
    data: rows,
    pagination: { page: query.page, pageSize: query.pageSize, total: Number(countRow?.total ?? 0) },
  };
}
