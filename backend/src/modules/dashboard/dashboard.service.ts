import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../db/pool.js';

export async function getDashboardOverview(userBranchId: number | null) {
  const branchFilter = userBranchId ? 'AND r.pickupBranchID = ?' : '';
  const branchParams = userBranchId ? [userBranchId] : [];

  const carBranchFilter = userBranchId ? 'AND c.branchID = ?' : '';

  const [
    [todaysPickups],
    [todaysReturns],
    [overdueRentals],
    [pendingRefunds],
    [complianceAlerts],
    [openBalances],
    [availableCars],
    [topBrands],
    [pendingConfirmations],
    [dateChangeRequests],
  ] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT r.reservationID, DATE_FORMAT(r.startDate, '%Y-%m-%d %H:%i:%s') AS startDate,
              r.status, r.confirmedAt, c.plate, b.brandName, mo.modelName,
              CONCAT(cl.name, ' ', cl.surname) AS clientName, cl.phone AS clientPhone,
              br.branchName
       FROM reservation r
       JOIN car c ON c.carID = r.carID
       JOIN model mo ON mo.modelID = c.modelID
       JOIN brand b ON b.brandID = mo.brandID
       JOIN client cl ON cl.clientID = r.clientID
       JOIN branch br ON br.branchID = r.pickupBranchID
       WHERE DATE(r.startDate) = CURDATE()
         AND r.status IN ('Pending', 'Confirmed')
         ${branchFilter}
       ORDER BY r.startDate ASC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT r.reservationID, DATE_FORMAT(r.endDate, '%Y-%m-%d %H:%i:%s') AS endDate,
              r.status, c.plate, b.brandName, mo.modelName,
              CONCAT(cl.name, ' ', cl.surname) AS clientName, cl.phone AS clientPhone,
              br.branchName
       FROM reservation r
       JOIN car c ON c.carID = r.carID
       JOIN model mo ON mo.modelID = c.modelID
       JOIN brand b ON b.brandID = mo.brandID
       JOIN client cl ON cl.clientID = r.clientID
       JOIN branch br ON br.branchID = r.pickupBranchID
       WHERE DATE(r.endDate) = CURDATE()
         AND r.status = 'Active'
         ${branchFilter}
       ORDER BY r.endDate ASC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT v.reservationID, v.clientName, v.clientSurname, v.clientPhone, v.carPlate,
              DATE_FORMAT(v.endDate, '%Y-%m-%d %H:%i:%s') AS endDate, v.hoursOverdue
       FROM view_overduereservations v
       JOIN reservation r ON r.reservationID = v.reservationID
       WHERE 1=1 ${branchFilter}
       ORDER BY v.hoursOverdue DESC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT v.reservationID, v.status, v.clientName, v.overpaymentToRefund, v.depositHeld
       FROM view_pendingrefunds v
       JOIN reservation r ON r.reservationID = v.reservationID
       WHERE 1=1 ${branchFilter}
       ORDER BY v.reservationID DESC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT v.carID, v.plate, v.branchName, v.status, v.currentMileage,
              DATE_FORMAT(v.insuranceExpiry, '%Y-%m-%d') AS insuranceExpiry,
              DATE_FORMAT(v.registrationExpiry, '%Y-%m-%d') AS registrationExpiry,
              DATE_FORMAT(v.inspectionExpiry, '%Y-%m-%d') AS inspectionExpiry,
              DATE_FORMAT(v.nextServiceDate, '%Y-%m-%d') AS nextServiceDate,
              v.nextServiceMileage, v.issues
       FROM view_carcompliance v
       JOIN car c ON c.carID = v.carID
       WHERE v.issues IS NOT NULL AND v.issues <> '' ${carBranchFilter}
       ORDER BY v.carID ASC
       LIMIT 25`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT v.reservationID, v.status, v.totalDue, v.paid, v.balance, v.paymentStatus,
              CONCAT(cl.name, ' ', cl.surname) AS clientName
       FROM view_reservationbalance v
       JOIN reservation r ON r.reservationID = v.reservationID
       JOIN client cl ON cl.clientID = r.clientID
       WHERE v.balance > 0 ${branchFilter}
       ORDER BY v.balance DESC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT v.carID, v.plate, v.brandName, v.modelName, v.categoryName, v.fuelType,
              v.transmission, v.dailyRate, v.branchName, v.thumbnail
       FROM view_availablecars v
       JOIN car c ON c.carID = v.carID
       WHERE 1=1 ${carBranchFilter}
       ORDER BY v.carID DESC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT brandName, totalReservations, totalRevenue, extraCharges
       FROM view_brandrevenue
       ORDER BY totalRevenue DESC
       LIMIT 10`,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT r.reservationID, DATE_FORMAT(r.startDate, '%Y-%m-%d %H:%i:%s') AS startDate,
              r.status, r.confirmedAt, c.plate, b.brandName, mo.modelName,
              CONCAT(cl.name, ' ', cl.surname) AS clientName, cl.phone AS clientPhone,
              br.branchName
       FROM reservation r
       JOIN car c ON c.carID = r.carID
       JOIN model mo ON mo.modelID = c.modelID
       JOIN brand b ON b.brandID = mo.brandID
       JOIN client cl ON cl.clientID = r.clientID
       JOIN branch br ON br.branchID = r.pickupBranchID
       WHERE r.status = 'Pending' AND r.confirmedAt IS NULL
         ${branchFilter}
       ORDER BY r.reservationID DESC
       LIMIT 20`,
      branchParams,
    ),
    pool.query<RowDataPacket[]>(
      `SELECT r.reservationID,
              DATE_FORMAT(r.startDate, '%Y-%m-%d %H:%i') AS startDate,
              DATE_FORMAT(r.endDate, '%Y-%m-%d %H:%i') AS endDate,
              DATE_FORMAT(r.requestedStartDate, '%Y-%m-%d %H:%i') AS requestedStartDate,
              DATE_FORMAT(r.requestedEndDate, '%Y-%m-%d %H:%i') AS requestedEndDate,
              r.dateChangeReason, r.status, c.plate, b.brandName, mo.modelName,
              CONCAT(cl.name, ' ', cl.surname) AS clientName, br.branchName
       FROM reservation r
       JOIN car c ON c.carID = r.carID
       JOIN model mo ON mo.modelID = c.modelID
       JOIN brand b ON b.brandID = mo.brandID
       JOIN client cl ON cl.clientID = r.clientID
       JOIN branch br ON br.branchID = r.pickupBranchID
       WHERE r.dateChangeStatus = 'Pending'
         ${branchFilter}
       ORDER BY r.dateChangeRequestedAt DESC
       LIMIT 20`,
      branchParams,
    ),
  ]);

  return {
    todaysPickups,
    todaysReturns,
    overdueRentals,
    pendingRefunds,
    complianceAlerts,
    openBalances,
    availableCars,
    topBrands,
    pendingConfirmations,
    dateChangeRequests,
  };
}

export async function getRevenueReport(from: string, to: string) {
  const [resultSets] = await pool.query<RowDataPacket[][]>('CALL sp_revenue_report(?, ?)', [from, to]);
  const rows = resultSets[0] ?? [];
  return rows;
}

export async function globalPosSearch(q: string, userBranchId: number | null) {
  const like = `%${q}%`;
  const numericId = /^\d+$/.test(q) ? Number(q) : -1;
  const resvBranchFilter = userBranchId ? 'AND r.pickupBranchID = ?' : '';
  const carBranchFilter = userBranchId ? 'AND c.branchID = ?' : '';
  const bParams = userBranchId ? [userBranchId] : [];

  const [[reservations], [cars], [clients]] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT r.reservationID, r.status, DATE_FORMAT(r.startDate, '%Y-%m-%d %H:%i') AS startDate,
              c.plate, CONCAT(cl.name, ' ', cl.surname) AS clientName
       FROM reservation r
       JOIN car c ON c.carID = r.carID
       JOIN client cl ON cl.clientID = r.clientID
       WHERE (r.reservationID = ? OR c.plate LIKE ? OR cl.name LIKE ? OR cl.surname LIKE ? OR cl.email LIKE ?)
         ${resvBranchFilter}
       ORDER BY r.reservationID DESC
       LIMIT 6`,
      [numericId, like, like, like, like, ...bParams],
    ),
    pool.query<RowDataPacket[]>(
      `SELECT c.carID, c.plate, c.status, b.brandName, mo.modelName, br.branchName
       FROM car c
       JOIN model mo ON mo.modelID = c.modelID
       JOIN brand b ON b.brandID = mo.brandID
       JOIN branch br ON br.branchID = c.branchID
       WHERE (c.plate LIKE ? OR b.brandName LIKE ? OR mo.modelName LIKE ?)
         ${carBranchFilter}
       ORDER BY c.carID DESC
       LIMIT 6`,
      [like, like, like, ...bParams],
    ),
    pool.query<RowDataPacket[]>(
      `SELECT clientID, name, surname, email, phone
       FROM client
       WHERE name LIKE ? OR surname LIKE ? OR email LIKE ? OR phone LIKE ?
       ORDER BY clientID DESC
       LIMIT 6`,
      [like, like, like, like],
    ),
  ]);

  return { reservations, cars, clients };
}
