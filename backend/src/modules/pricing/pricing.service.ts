import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withDbSession, withTransaction } from '../../db/pool.js';
import { NotFoundError } from '../../errors/AppError.js';

export async function listCategoryPrices(categoryID?: number) {
  const where = categoryID ? 'WHERE cp.categoryID = ?' : '';
  const params = categoryID ? [categoryID] : [];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT cp.priceID, cp.categoryID, cc.categoryName, cp.dailyRate, cp.isSeasonal,
            cp.seasonName, DATE_FORMAT(cp.effectiveFrom, '%Y-%m-%d') AS effectiveFrom,
            DATE_FORMAT(cp.effectiveTo, '%Y-%m-%d') AS effectiveTo
     FROM categoryprice cp
     JOIN carcategory cc ON cc.categoryID = cp.categoryID
     ${where}
     ORDER BY cc.categoryName ASC, cp.isSeasonal ASC, cp.effectiveFrom DESC`,
    params,
  );
  return rows;
}

export async function setCategoryBasePrice(
  userId: number,
  input: { categoryID: number; dailyRate: number; effectiveFrom: string },
) {
  return withTransaction(userId, async (conn) => {
    await conn.query('CALL sp_set_category_price(?, ?, ?)', [
      input.categoryID,
      input.dailyRate.toFixed(2),
      input.effectiveFrom,
    ]);
  });
}

export async function setCategorySeasonPrice(
  userId: number,
  input: { categoryID: number; dailyRate: number; effectiveFrom: string; effectiveTo: string; seasonName: string },
) {
  return withTransaction(userId, async (conn) => {
    await conn.query('CALL sp_set_category_season(?, ?, ?, ?, ?)', [
      input.categoryID,
      input.dailyRate.toFixed(2),
      input.effectiveFrom,
      input.effectiveTo,
      input.seasonName,
    ]);
  });
}

export async function deleteCategoryPrice(userId: number, priceId: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>('DELETE FROM categoryprice WHERE priceID = ?', [priceId]);
    if (res.affectedRows === 0) throw new NotFoundError('Category price not found');
  });
}

export async function listPromos(query: { page: number; pageSize: number; q?: string; isActive?: string }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.q) {
    where.push('(p.code LIKE ? OR p.description LIKE ?)');
    params.push(`%${query.q}%`, `%${query.q}%`);
  }
  if (query.isActive !== undefined) {
    where.push('p.isActive = ?');
    params.push(Number(query.isActive));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.pageSize;

  const [[countRow]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM promocode p ${whereSql}`,
    params,
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.promoCodeID, p.code, p.description, p.discountType, p.discountValue,
            DATE_FORMAT(p.validFrom, '%Y-%m-%d') AS validFrom,
            DATE_FORMAT(p.validTo, '%Y-%m-%d') AS validTo,
            p.minDays, p.maxUses, p.categoryID, cc.categoryName, p.isActive,
            (SELECT COUNT(*) FROM reservation r WHERE r.promoCodeID = p.promoCodeID) AS timesUsed
     FROM promocode p
     LEFT JOIN carcategory cc ON cc.categoryID = p.categoryID
     ${whereSql}
     ORDER BY p.promoCodeID DESC
     LIMIT ? OFFSET ?`,
    [...params, query.pageSize, offset],
  );
  return {
    data: rows,
    pagination: { page: query.page, pageSize: query.pageSize, total: Number(countRow?.total ?? 0) },
  };
}

export async function createPromo(
  userId: number,
  input: {
    code: string;
    description?: string | null;
    discountType: 'Percent' | 'Fixed';
    discountValue: number;
    validFrom: string;
    validTo: string;
    minDays: number;
    maxUses?: number | null;
    categoryID?: number | null;
    isActive: boolean;
  },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO promocode (code, description, discountType, discountValue, validFrom, validTo, minDays, maxUses, categoryID, isActive)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.code,
        input.description ?? null,
        input.discountType,
        input.discountValue.toFixed(2),
        input.validFrom,
        input.validTo,
        input.minDays,
        input.maxUses ?? null,
        input.categoryID ?? null,
        input.isActive ? 1 : 0,
      ],
    );
    return { promoCodeID: res.insertId };
  });
}

export async function updatePromo(
  userId: number,
  id: number,
  input: {
    code: string;
    description?: string | null;
    discountType: 'Percent' | 'Fixed';
    discountValue: number;
    validFrom: string;
    validTo: string;
    minDays: number;
    maxUses?: number | null;
    categoryID?: number | null;
    isActive: boolean;
  },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      `UPDATE promocode
       SET code = ?, description = ?, discountType = ?, discountValue = ?, validFrom = ?, validTo = ?,
           minDays = ?, maxUses = ?, categoryID = ?, isActive = ?
       WHERE promoCodeID = ?`,
      [
        input.code,
        input.description ?? null,
        input.discountType,
        input.discountValue.toFixed(2),
        input.validFrom,
        input.validTo,
        input.minDays,
        input.maxUses ?? null,
        input.categoryID ?? null,
        input.isActive ? 1 : 0,
        id,
      ],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Promo code not found');
  });
}

export async function togglePromo(userId: number, id: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE promocode SET isActive = NOT isActive WHERE promoCodeID = ?',
      [id],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Promo code not found');
  });
}

export async function deletePromo(userId: number, id: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>('DELETE FROM promocode WHERE promoCodeID = ?', [id]);
    if (res.affectedRows === 0) throw new NotFoundError('Promo code not found');
  });
}

export async function listLoyaltyTiers() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT tierID, tierName, minCompletedRentals, discountPercent, isActive
     FROM loyaltytier
     ORDER BY minCompletedRentals ASC`,
  );
  return rows;
}

export async function createLoyaltyTier(
  userId: number,
  input: { tierName: string; minCompletedRentals: number; discountPercent: number; isActive: boolean },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'INSERT INTO loyaltytier (tierName, minCompletedRentals, discountPercent, isActive) VALUES (?, ?, ?, ?)',
      [input.tierName, input.minCompletedRentals, input.discountPercent.toFixed(2), input.isActive ? 1 : 0],
    );
    return { tierID: res.insertId };
  });
}

export async function updateLoyaltyTier(
  userId: number,
  id: number,
  input: { tierName: string; minCompletedRentals: number; discountPercent: number; isActive: boolean },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE loyaltytier SET tierName = ?, minCompletedRentals = ?, discountPercent = ?, isActive = ? WHERE tierID = ?',
      [input.tierName, input.minCompletedRentals, input.discountPercent.toFixed(2), input.isActive ? 1 : 0, id],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Loyalty tier not found');
  });
}

export async function toggleLoyaltyTier(userId: number, id: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE loyaltytier SET isActive = NOT isActive WHERE tierID = ?',
      [id],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Loyalty tier not found');
  });
}

export async function deleteLoyaltyTier(userId: number, id: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>('DELETE FROM loyaltytier WHERE tierID = ?', [id]);
    if (res.affectedRows === 0) throw new NotFoundError('Loyalty tier not found');
  });
}

export async function listExtras() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT extraID, extraName, pricingType, unitPrice, isActive
     FROM rentalextra
     ORDER BY extraName ASC`,
  );
  return rows;
}

export async function createExtra(
  userId: number,
  input: { extraName: string; pricingType: 'PerDay' | 'Flat'; unitPrice: number; isActive: boolean },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'INSERT INTO rentalextra (extraName, pricingType, unitPrice, isActive) VALUES (?, ?, ?, ?)',
      [input.extraName, input.pricingType, input.unitPrice.toFixed(2), input.isActive ? 1 : 0],
    );
    return { extraID: res.insertId };
  });
}

export async function updateExtra(
  userId: number,
  id: number,
  input: { extraName: string; pricingType: 'PerDay' | 'Flat'; unitPrice: number; isActive: boolean },
) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE rentalextra SET extraName = ?, pricingType = ?, unitPrice = ?, isActive = ? WHERE extraID = ?',
      [input.extraName, input.pricingType, input.unitPrice.toFixed(2), input.isActive ? 1 : 0, id],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Rental extra not found');
  });
}

export async function toggleExtra(userId: number, id: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      'UPDATE rentalextra SET isActive = NOT isActive WHERE extraID = ?',
      [id],
    );
    if (res.affectedRows === 0) throw new NotFoundError('Rental extra not found');
  });
}

export async function deleteExtra(userId: number, id: number) {
  return withDbSession(userId, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>('DELETE FROM rentalextra WHERE extraID = ?', [id]);
    if (res.affectedRows === 0) throw new NotFoundError('Rental extra not found');
  });
}
