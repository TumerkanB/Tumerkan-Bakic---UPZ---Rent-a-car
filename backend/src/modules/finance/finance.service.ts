import type { RowDataPacket } from 'mysql2/promise';
import { pool, withDbSession } from '../../db/pool.js';
import { NotFoundError } from '../../errors/AppError.js';

interface CountRow extends RowDataPacket {
  total: number;
}

export async function listPayments(params: {
  page: number;
  pageSize: number;
  q?: string;
  paymentType?: string;
  fromDate?: string;
  toDate?: string;
  userBranchId: number | null;
}) {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (params.userBranchId !== null) {
    conditions.push('r.pickupBranchID = ?');
    values.push(params.userBranchId);
  }
  if (params.paymentType) {
    conditions.push('vp.paymentType = ?');
    values.push(params.paymentType);
  }
  if (params.fromDate) {
    conditions.push('DATE(vp.paidAt) >= ?');
    values.push(params.fromDate);
  }
  if (params.toDate) {
    conditions.push('DATE(vp.paidAt) <= ?');
    values.push(params.toDate);
  }
  if (params.q) {
    conditions.push('(vp.receiptNumber LIKE ? OR vp.reference LIKE ? OR CAST(vp.reservationID AS CHAR) = ?)');
    const p = `%${params.q}%`;
    values.push(p, p, params.q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (params.page - 1) * params.pageSize;

  const [countRows] = await pool.query<
    (CountRow & { netAmountBase: number })[]
  >(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(IF(vp.paymentType IN ('Payment', 'Deposit'), vp.amountBase, -vp.amountBase)), 0) AS netAmountBase
     FROM view_payment vp
     JOIN reservation r ON r.reservationID = vp.reservationID
     ${where}`,
    values,
  );
  const [data] = await pool.query<RowDataPacket[]>(
    `SELECT vp.*
     FROM view_payment vp
     JOIN reservation r ON r.reservationID = vp.reservationID
     ${where}
     ORDER BY vp.paidAt DESC, vp.paymentID DESC
     LIMIT ? OFFSET ?`,
    [...values, params.pageSize, offset],
  );

  return {
    data,
    total: countRows[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
    summary: {
      netAmountBase: Number(countRows[0]?.netAmountBase ?? 0),
    },
  };
}

export async function listPendingRefunds(userBranchId: number | null) {
  const where = userBranchId !== null ? 'WHERE r.pickupBranchID = ?' : '';
  const params = userBranchId !== null ? [userBranchId] : [];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT vpr.*
     FROM view_pendingrefunds vpr
     JOIN reservation r ON r.reservationID = vpr.reservationID
     ${where}
     ORDER BY vpr.reservationID DESC`,
    params,
  );
  return rows;
}

export async function refundOverpayment(userId: number, reservationID: number, method: string) {
  await withDbSession(userId, async (conn) => {
    await conn.query(`CALL sp_refund_overpayment(?, ?)`, [reservationID, method]);
  });
}

export async function listInvoices(params: {
  page: number;
  pageSize: number;
  q?: string;
  invoiceStatus?: string;
  invoiceType?: string;
  fromDate?: string;
  toDate?: string;
  userBranchId: number | null;
}) {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (params.userBranchId !== null) {
    conditions.push('r.pickupBranchID = ?');
    values.push(params.userBranchId);
  }
  if (params.invoiceStatus) {
    conditions.push('vi.status = ?');
    values.push(params.invoiceStatus);
  }
  if (params.invoiceType) {
    conditions.push('vi.invoiceType = ?');
    values.push(params.invoiceType);
  }
  if (params.fromDate) {
    conditions.push('DATE(vi.issuedAt) >= ?');
    values.push(params.fromDate);
  }
  if (params.toDate) {
    conditions.push('DATE(vi.issuedAt) <= ?');
    values.push(params.toDate);
  }
  if (params.q) {
    conditions.push('(vi.invoiceNumber LIKE ? OR vi.customerName LIKE ? OR CAST(vi.reservationID AS CHAR) = ?)');
    const p = `%${params.q}%`;
    values.push(p, p, params.q);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (params.page - 1) * params.pageSize;

  const [countRows] = await pool.query<
    (CountRow & { totalSubtotal: number; totalTax: number; totalAmount: number })[]
  >(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(IF(vi.status = 'Issued', vi.subtotal, 0)), 0) AS totalSubtotal,
            COALESCE(SUM(IF(vi.status = 'Issued', vi.taxTotal, 0)), 0) AS totalTax,
            COALESCE(SUM(IF(vi.status = 'Issued', vi.total, 0)), 0) AS totalAmount
     FROM view_invoice vi
     JOIN reservation r ON r.reservationID = vi.reservationID
     ${where}`,
    values,
  );
  const [data] = await pool.query<RowDataPacket[]>(
    `SELECT vi.*
     FROM view_invoice vi
     JOIN reservation r ON r.reservationID = vi.reservationID
     ${where}
     ORDER BY vi.issuedAt DESC, vi.invoiceID DESC
     LIMIT ? OFFSET ?`,
    [...values, params.pageSize, offset],
  );

  return {
    data,
    total: countRows[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
    summary: {
      totalSubtotal: Number(countRows[0]?.totalSubtotal ?? 0),
      totalTax: Number(countRows[0]?.totalTax ?? 0),
      totalAmount: Number(countRows[0]?.totalAmount ?? 0),
    },
  };
}

export async function listUninvoicedReservations(userBranchId: number | null) {
  const branchCond = userBranchId !== null ? 'AND r.pickupBranchID = ?' : '';
  const params = userBranchId !== null ? [userBranchId] : [];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT vis.*
     FROM view_invoicestatus vis
     JOIN reservation r ON r.reservationID = vis.reservationID
     WHERE vis.invoiceState IN ('NotInvoiced', 'Outdated') ${branchCond}
     ORDER BY vis.reservationID DESC`,
    params,
  );
  return rows;
}

export async function getInvoiceDetail(invoiceID: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT i.*, u.username AS issuedBy
     FROM invoice i
     LEFT JOIN \`user\` u ON u.userID = i.issuedByUserID
     WHERE i.invoiceID = ?
     LIMIT 1`,
    [invoiceID],
  );
  const invoice = rows[0];
  if (!invoice) throw new NotFoundError('Invoice not found');

  const [lines] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM invoiceline WHERE invoiceID = ? ORDER BY lineNo ASC`,
    [invoiceID],
  );

  return { invoice, lines };
}

export async function voidInvoice(userId: number, invoiceID: number, reason: string) {
  return withDbSession(userId, async (conn) => {
    await conn.query(`CALL sp_void_invoice(?, ?, @out_crn_id)`, [invoiceID, reason]);
    const [out] = await conn.query<RowDataPacket[]>(`SELECT @out_crn_id AS creditNoteID`);
    return { creditNoteID: Number(out[0]?.creditNoteID) };
  });
}

export async function issueInvoice(userId: number, reservationID: number) {
  return withDbSession(userId, async (conn) => {
    await conn.query(`CALL sp_issue_invoice(?, @out_inv_id)`, [reservationID]);
    const [out] = await conn.query<RowDataPacket[]>(`SELECT @out_inv_id AS invoiceID`);
    return { invoiceID: Number(out[0]?.invoiceID) };
  });
}

export async function issueReadyInvoices(
  userId: number,
  userBranchId: number | null,
  reservationIDs?: number[],
) {
  const queue = await listUninvoicedReservations(userBranchId);
  const idFilter = reservationIDs ? new Set(reservationIDs) : null;

  const filtered = idFilter
    ? queue.filter((row) => idFilter.has(Number(row.reservationID)))
    : queue;
  const readyRows = filtered.filter((row) => row.invoiceState === 'NotInvoiced');
  const skippedOutdatedCount = filtered.filter((row) => row.invoiceState === 'Outdated').length;

  const issued: Array<{ reservationID: number; invoiceID: number }> = [];
  const failed: Array<{ reservationID: number; message: string }> = [];

  if (readyRows.length > 0) {
    await withDbSession(userId, async (conn) => {
      for (const row of readyRows) {
        const resId = Number(row.reservationID);
        try {
          await conn.query(`CALL sp_issue_invoice(?, @out_inv_id)`, [resId]);
          const [out] = await conn.query<RowDataPacket[]>(`SELECT @out_inv_id AS invoiceID`);
          issued.push({ reservationID: resId, invoiceID: Number(out[0]?.invoiceID) });
        } catch (err) {
          failed.push({
            reservationID: resId,
            message: err instanceof Error ? err.message : 'Unable to issue invoice',
          });
        }
      }
    });
  }

  return {
    issuedCount: issued.length,
    skippedOutdatedCount,
    failedCount: failed.length,
    issued,
    failed,
  };
}
