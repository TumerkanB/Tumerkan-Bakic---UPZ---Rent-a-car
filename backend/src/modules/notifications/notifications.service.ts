import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../db/pool.js';
import { ensureAuthNotificationSchema } from '../../db/schemaUpdates.js';
import { NotFoundError } from '../../errors/AppError.js';
import type { AuthUser } from '../../middleware/auth.js';

export type NotificationSeverity = 'info' | 'warning' | 'danger' | 'success';

export interface StaffNotificationItem {
  id: string;
  category: 'unconfirmed_booking' | 'date_change_request' | 'pending_verification' | 'overdue_rental';
  severity: NotificationSeverity;
  title: string;
  description: string;
  timestamp: string;
  href: string;
}

export interface StaffNotificationsResponse {
  counts: {
    total: number;
    unconfirmedBookings: number;
    pendingDateChanges: number;
    pendingVerifications: number;
    overdueRentals: number;
  };
  items: StaffNotificationItem[];
}

export interface ClientNotificationItem {
  id: string;
  category:
    | 'booking_confirmed'
    | 'booking_declined'
    | 'date_change_decision'
    | 'verification_decision'
    | 'upcoming_pickup'
    | 'payment_due';
  severity: NotificationSeverity;
  title: string;
  description: string;
  timestamp: string;
  href: string;
  isRead: boolean;
}

export interface ClientNotificationsResponse {
  unreadCount: number;
  readAt: string | null;
  items: ClientNotificationItem[];
}

function toIsoString(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export async function getStaffNotifications(user: AuthUser): Promise<StaffNotificationsResponse> {
  const isAdmin = user.roleName === 'Admin';
  const canManageReservations = isAdmin || user.permissions.includes('MANAGE_RESERVATIONS');
  const canManageClients = isAdmin || user.permissions.includes('MANAGE_CLIENTS');

  const branchFilter = user.branchID ? 'AND r.pickupBranchID = ?' : '';
  const branchParams = user.branchID ? [user.branchID] : [];

  let unconfirmedBookings = 0;
  let pendingDateChanges = 0;
  let pendingVerifications = 0;
  let overdueRentals = 0;
  const items: StaffNotificationItem[] = [];

  if (canManageReservations) {
    const [[unconfCountRow], [unconfRows], [dcCountRow], [dcRows], [overdueCountRow], [overdueRows]] =
      await Promise.all([
        pool.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM reservation r WHERE r.status = 'Pending' AND r.confirmedAt IS NULL ${branchFilter}`,
          branchParams,
        ),
        pool.query<RowDataPacket[]>(
          `SELECT r.reservationID, r.createdAt, r.startDate,
                  CONCAT(cl.name, ' ', cl.surname) AS clientName,
                  b.brandName, mo.modelName, c.plate, br.branchName
           FROM reservation r
           JOIN \`client\` cl ON cl.clientID = r.clientID
           JOIN car c ON c.carID = r.carID
           JOIN model mo ON mo.modelID = c.modelID
           JOIN brand b ON b.brandID = mo.brandID
           JOIN branch br ON br.branchID = r.pickupBranchID
           WHERE r.status = 'Pending' AND r.confirmedAt IS NULL ${branchFilter}
           ORDER BY r.reservationID DESC
           LIMIT 10`,
          branchParams,
        ),
        pool.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM reservation r WHERE r.dateChangeStatus = 'Pending' ${branchFilter}`,
          branchParams,
        ),
        pool.query<RowDataPacket[]>(
          `SELECT r.reservationID, r.dateChangeRequestedAt,
                  CONCAT(cl.name, ' ', cl.surname) AS clientName,
                  b.brandName, mo.modelName, c.plate
           FROM reservation r
           JOIN \`client\` cl ON cl.clientID = r.clientID
           JOIN car c ON c.carID = r.carID
           JOIN model mo ON mo.modelID = c.modelID
           JOIN brand b ON b.brandID = mo.brandID
           WHERE r.dateChangeStatus = 'Pending' ${branchFilter}
           ORDER BY r.dateChangeRequestedAt DESC
           LIMIT 10`,
          branchParams,
        ),
        pool.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt
           FROM view_overduereservations v
           JOIN reservation r ON r.reservationID = v.reservationID
           WHERE 1=1 ${branchFilter}`,
          branchParams,
        ),
        pool.query<RowDataPacket[]>(
          `SELECT v.reservationID, v.clientName, v.clientSurname, v.carPlate, v.endDate, v.hoursOverdue
           FROM view_overduereservations v
           JOIN reservation r ON r.reservationID = v.reservationID
           WHERE 1=1 ${branchFilter}
           ORDER BY v.hoursOverdue DESC
           LIMIT 10`,
          branchParams,
        ),
      ]);

    unconfirmedBookings = Number(unconfCountRow[0]?.cnt ?? 0);
    pendingDateChanges = Number(dcCountRow[0]?.cnt ?? 0);
    overdueRentals = Number(overdueCountRow[0]?.cnt ?? 0);

    for (const row of overdueRows) {
      items.push({
        id: `overdue-${row.reservationID}`,
        category: 'overdue_rental',
        severity: 'danger',
        title: `Overdue rental #${row.reservationID} (${row.carPlate})`,
        description: `${row.clientName} ${row.clientSurname} is ${row.hoursOverdue}h past scheduled return.`,
        timestamp: toIsoString(row.endDate),
        href: `/reservations/${row.reservationID}`,
      });
    }

    for (const row of unconfRows) {
      items.push({
        id: `unconfirmed-${row.reservationID}`,
        category: 'unconfirmed_booking',
        severity: 'warning',
        title: `Booking #${row.reservationID} awaits confirmation`,
        description: `${row.clientName} · ${row.brandName} ${row.modelName} (${row.plate}) at ${row.branchName}`,
        timestamp: toIsoString(row.createdAt ?? row.startDate),
        href: `/reservations/${row.reservationID}`,
      });
    }

    for (const row of dcRows) {
      items.push({
        id: `date-change-${row.reservationID}`,
        category: 'date_change_request',
        severity: 'info',
        title: `Date-change request #${row.reservationID}`,
        description: `${row.clientName} requested schedule changes for ${row.brandName} ${row.modelName} (${row.plate}).`,
        timestamp: toIsoString(row.dateChangeRequestedAt),
        href: `/reservations/${row.reservationID}`,
      });
    }
  }

  if (canManageClients) {
    const [[verCountRow], [verRows]] = await Promise.all([
      pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS cnt FROM verification WHERE isVerified = 0`),
      pool.query<RowDataPacket[]>(
        `SELECT v.verificationID, v.documentType, v.documentID,
                CONCAT(cl.name, ' ', cl.surname) AS clientName
         FROM verification v
         JOIN \`client\` cl ON cl.clientID = v.clientID
         WHERE v.isVerified = 0
         ORDER BY v.verificationID DESC
         LIMIT 10`,
      ),
    ]);

    pendingVerifications = Number(verCountRow[0]?.cnt ?? 0);
    for (const row of verRows) {
      items.push({
        id: `verification-${row.verificationID}`,
        category: 'pending_verification',
        severity: 'info',
        title: `Pending ${row.documentType} verification`,
        description: `${row.clientName} (${row.documentID}) is awaiting document review.`,
        timestamp: new Date().toISOString(),
        href: '/documents/queue',
      });
    }
  }

  const total = unconfirmedBookings + pendingDateChanges + pendingVerifications + overdueRentals;
  return {
    counts: {
      total,
      unconfirmedBookings,
      pendingDateChanges,
      pendingVerifications,
      overdueRentals,
    },
    items: items.slice(0, 25),
  };
}

export async function getClientNotifications(clientID: number): Promise<ClientNotificationsResponse> {
  await ensureAuthNotificationSchema();

  const [clientRows] = await pool.query<RowDataPacket[]>(
    `SELECT notificationsReadAt FROM \`client\` WHERE clientID = ? LIMIT 1`,
    [clientID],
  );
  if (!clientRows[0]) {
    throw new NotFoundError('Client account not found');
  }
  const readAtRaw = clientRows[0].notificationsReadAt as Date | string | null;
  const readAtMs = readAtRaw ? new Date(readAtRaw).getTime() : null;

  const [[reservationRows], [verificationRows]] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT r.reservationID, r.status, r.startDate, r.endDate, r.confirmedAt,
              r.cancelledAt, r.cancellationReason, r.updatedAt,
              r.dateChangeStatus, r.dateChangeNote, r.dateChangeRequestedAt,
              b.brandName, mo.modelName, c.plate, pb.branchName,
              COALESCE(vb.balance, 0) AS balance,
              COALESCE(vb.depositRequired, 0) AS depositRequired,
              COALESCE(vb.depositHeld, 0) AS depositHeld
       FROM reservation r
       JOIN car c ON c.carID = r.carID
       JOIN model mo ON mo.modelID = c.modelID
       JOIN brand b ON b.brandID = mo.brandID
       JOIN branch pb ON pb.branchID = r.pickupBranchID
       LEFT JOIN view_reservationbalance vb ON vb.reservationID = r.reservationID
       WHERE r.clientID = ?
       ORDER BY r.reservationID DESC
       LIMIT 20`,
      [clientID],
    ),
    pool.query<RowDataPacket[]>(
      `SELECT v.verificationID, v.documentType, v.documentID, v.isVerified, v.verifiedAt, v.attribute,
              (SELECT MAX(e.createdAt)
               FROM emaillog e
               WHERE e.relatedEntityType = 'verification'
                 AND e.relatedEntityID = v.verificationID
                 AND e.eventType = 'verification_rejected') AS rejectedAt
       FROM verification v
       WHERE v.clientID = ?
       ORDER BY v.verificationID DESC
       LIMIT 10`,
      [clientID],
    ),
  ]);

  const rawItems: Omit<ClientNotificationItem, 'isRead'>[] = [];
  const nowMs = Date.now();
  const soonThresholdMs = nowMs + 48 * 60 * 60 * 1000;

  for (const r of reservationRows) {
    if (r.status === 'Pending' && r.confirmedAt) {
      rawItems.push({
        id: `res-confirmed-${r.reservationID}`,
        category: 'booking_confirmed',
        severity: 'success',
        title: `Booking #${r.reservationID} confirmed`,
        description: `${r.brandName} ${r.modelName} (${r.plate}) is confirmed for pick-up at ${r.branchName}.`,
        timestamp: toIsoString(r.confirmedAt),
        href: '/account?tab=reservations',
      });
    }

    if (
      r.status === 'Cancelled' &&
      typeof r.cancellationReason === 'string' &&
      r.cancellationReason.startsWith('Declined by admin:')
    ) {
      rawItems.push({
        id: `res-declined-${r.reservationID}`,
        category: 'booking_declined',
        severity: 'danger',
        title: `Booking #${r.reservationID} declined`,
        description: `${r.brandName} ${r.modelName}: ${r.cancellationReason}`,
        timestamp: toIsoString(r.cancelledAt ?? r.updatedAt),
        href: '/account?tab=reservations',
      });
    }

    if (r.dateChangeStatus === 'Approved' || r.dateChangeStatus === 'Rejected') {
      const approved = r.dateChangeStatus === 'Approved';
      rawItems.push({
        id: `res-dc-${r.reservationID}-${r.dateChangeStatus}`,
        category: 'date_change_decision',
        severity: approved ? 'success' : 'warning',
        title: `Date change ${approved ? 'approved' : 'declined'} (#${r.reservationID})`,
        description: r.dateChangeNote
          ? String(r.dateChangeNote)
          : `${r.brandName} ${r.modelName} schedule request was ${r.dateChangeStatus.toLowerCase()}.`,
        timestamp: toIsoString(r.updatedAt ?? r.dateChangeRequestedAt),
        href: '/account?tab=reservations',
      });
    }

    const startMs = new Date(r.startDate).getTime();
    if (
      (r.status === 'Pending' || r.status === 'Active') &&
      r.confirmedAt &&
      !Number.isNaN(startMs) &&
      startMs > nowMs &&
      startMs <= soonThresholdMs
    ) {
      rawItems.push({
        id: `res-pickup-soon-${r.reservationID}`,
        category: 'upcoming_pickup',
        severity: 'info',
        title: `Upcoming pick-up for #${r.reservationID}`,
        description: `${r.brandName} ${r.modelName} (${r.plate}) starts within 48 hours at ${r.branchName}.`,
        timestamp: toIsoString(r.confirmedAt),
        href: '/account?tab=reservations',
      });
    }

    const remainingDeposit = Math.max(0, Number(r.depositRequired ?? 0) - Number(r.depositHeld ?? 0));
    const remainingBalance = Math.max(0, Number(r.balance ?? 0));
    if (r.status === 'Pending' && r.confirmedAt && (remainingDeposit > 0.01 || remainingBalance > 0.01)) {
      rawItems.push({
        id: `res-payment-${r.reservationID}`,
        category: 'payment_due',
        severity: 'warning',
        title: `Online payment open (#${r.reservationID})`,
        description: `Balance due €${remainingBalance.toFixed(2)}${remainingDeposit > 0.01 ? ` · Deposit due €${remainingDeposit.toFixed(2)}` : ''}.`,
        timestamp: toIsoString(r.confirmedAt),
        href: '/account?tab=reservations',
      });
    }
  }

  for (const v of verificationRows) {
    if (Number(v.isVerified) === 1 && v.verifiedAt) {
      rawItems.push({
        id: `ver-approved-${v.verificationID}`,
        category: 'verification_decision',
        severity: 'success',
        title: `${v.documentType} verified`,
        description: `Document ${v.documentID} has been approved by staff.`,
        timestamp: toIsoString(v.verifiedAt),
        href: '/account?tab=documents',
      });
    } else if (Number(v.isVerified) === 0 && v.rejectedAt) {
      rawItems.push({
        id: `ver-rejected-${v.verificationID}`,
        category: 'verification_decision',
        severity: 'warning',
        title: `${v.documentType} requires update`,
        description: v.attribute
          ? `Review note: ${v.attribute}`
          : `Document ${v.documentID} was not approved. Please submit an updated copy.`,
        timestamp: toIsoString(v.rejectedAt),
        href: '/account?tab=documents',
      });
    }
  }

  rawItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const sliced = rawItems.slice(0, 20).map((item) => {
    const itemMs = new Date(item.timestamp).getTime();
    const isRead = readAtMs !== null && !Number.isNaN(itemMs) && itemMs <= readAtMs;
    return { ...item, isRead };
  });

  return {
    unreadCount: sliced.filter((i) => !i.isRead).length,
    readAt: readAtRaw ? toIsoString(readAtRaw) : null,
    items: sliced,
  };
}

export async function markClientNotificationsRead(clientID: number): Promise<{ ok: true; readAt: string }> {
  await ensureAuthNotificationSchema();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE \`client\` SET notificationsReadAt = NOW() WHERE clientID = ?`,
    [clientID],
  );
  if (res.affectedRows === 0) {
    throw new NotFoundError('Client account not found');
  }
  return { ok: true, readAt: new Date().toISOString() };
}
