import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { env } from '../../config/env.js';
import { pool, withDbSession, withTransaction } from '../../db/pool.js';
import { ensureAuthNotificationSchema } from '../../db/schemaUpdates.js';
import { ConflictError, NotFoundError, UnauthorizedError, BadRequestError } from '../../errors/AppError.js';
import type { AuthClient } from '../../middleware/auth.js';
import { notifyReservationCreated } from '../notifications/email.service.js';
import type {
  ClientBookingQuoteInput,
  CreateClientReservationInput,
  PayClientReservationInput,
  RequestDateChangeInput,
  SubmitClientVerificationInput,
  UpdateProfileInput,
} from './clientAccount.schema.js';

interface ClientProfileRow extends RowDataPacket {
  clientID: number;
  name: string;
  surname: string;
  email: string;
  phone: string | null;
  username: string;
  dateOfBirth: string | null;
  bookingEmails: number;
  lastLoginAt: Date | null;
  createdAt: Date;
  addressID: number | null;
  street: string | null;
  number: string | null;
  apt: string | null;
  zip: string | null;
  cityID: number | null;
  cityName: string | null;
  countryID: number | null;
  countryName: string | null;
}

interface SummaryRow extends RowDataPacket {
  totalRentals: number;
  lifetimeSpend: number;
  loyaltyDiscountPercent: number;
}

interface AuthPasswordRow extends RowDataPacket {
  clientID: number;
  name: string;
  surname: string;
  email: string;
  username: string;
  password: string;
  addressID: number | null;
}

function signClientToken(client: AuthClient): string {
  const signOptions: SignOptions = {
    expiresIn: env.jwt.expiresIn as SignOptions['expiresIn'],
  };
  return jwt.sign(client, env.jwt.secret, signOptions);
}

export async function getClientAccountOverview(clientID: number) {
  await ensureAuthNotificationSchema();
  const [profileRows] = await pool.query<ClientProfileRow[]>(
    `SELECT cl.clientID, cl.name, cl.surname, cl.email, cl.phone, cl.username,
            DATE_FORMAT(cl.dateOfBirth, '%Y-%m-%d') AS dateOfBirth,
            COALESCE(cl.bookingEmails, 1) AS bookingEmails,
            cl.lastLoginAt, cl.createdAt, cl.addressID,
            a.street, a.number, a.apt, a.zip,
            ci.cityID, ci.cityName, co.countryID, co.countryName
     FROM \`client\` cl
     LEFT JOIN address a ON a.addressID = cl.addressID
     LEFT JOIN city ci ON ci.cityID = a.cityID
     LEFT JOIN country co ON co.countryID = ci.countryID
     WHERE cl.clientID = ?
     LIMIT 1`,
    [clientID],
  );

  const rawProfile = profileRows[0];
  if (!rawProfile) {
    throw new NotFoundError('Client account not found');
  }
  const profile = {
    ...rawProfile,
    bookingEmails: Number(rawProfile.bookingEmails) !== 0,
  };

  const [summaryRows] = await pool.query<SummaryRow[]>(
    `SELECT COALESCE(vs.totalRentals, 0) AS totalRentals,
            COALESCE(vs.lifetimeSpend, 0) AS lifetimeSpend,
            fn_loyalty_percent(?) AS loyaltyDiscountPercent
     FROM view_clientsummary vs
     WHERE vs.clientID = ?
     LIMIT 1`,
    [clientID, clientID],
  );

  const [reservations] = await pool.query<RowDataPacket[]>(
    `SELECT r.reservationID, r.startDate, r.endDate, r.returnedAt, r.status,
            r.confirmedAt, uconf.username AS confirmedBy, r.cancellationReason,
            r.requestedStartDate, r.requestedEndDate, r.dateChangeStatus,
            r.dateChangeReason, r.dateChangeRequestedAt, r.dateChangeNote,
            r.totalPrice, r.discountAmount, r.depositAmount, pm.code AS promoCode,
            c.carID, c.plate, c.fuelType, c.transmission,
            b.brandName, mo.modelName, cc.categoryName,
            pb.branchName AS pickupBranch,
            COALESCE(dl.locationName, pb.branchName) AS dropoffPlace,
            (SELECT i.fileReference FROM carimage i WHERE i.carID = c.carID AND i.isPrimary = 1 LIMIT 1) AS thumbnail,
            vb.totalDue, vb.paid, vb.balance, vb.paymentStatus, vb.depositHeld
     FROM reservation r
     JOIN car c ON c.carID = r.carID
     JOIN model mo ON mo.modelID = c.modelID
     JOIN brand b ON b.brandID = mo.brandID
     JOIN carcategory cc ON cc.categoryID = c.categoryID
     JOIN branch pb ON pb.branchID = r.pickupBranchID
     LEFT JOIN dropofflocation dl ON dl.locationID = r.dropoffLocationID
     LEFT JOIN promocode pm ON pm.promoCodeID = r.promoCodeID
     LEFT JOIN \`user\` uconf ON uconf.userID = r.confirmedByUserID
     LEFT JOIN view_reservationbalance vb ON vb.reservationID = r.reservationID
     WHERE r.clientID = ?
     ORDER BY r.startDate DESC`,
    [clientID],
  );

  const [verifications] = await pool.query<RowDataPacket[]>(
    `SELECT v.verificationID, v.documentType, v.documentID, v.attribute, v.fileReference,
            DATE_FORMAT(v.issueDate, '%Y-%m-%d') AS issueDate,
            DATE_FORMAT(v.expiryDate, '%Y-%m-%d') AS expiryDate,
            v.isVerified, v.verifiedAt, co.countryName AS documentCountry
     FROM verification v
     LEFT JOIN country co ON co.countryID = v.documentCountryID
     WHERE v.clientID = ?
     ORDER BY v.verificationID DESC`,
    [clientID],
  );

  const [payments] = await pool.query<RowDataPacket[]>(
    `SELECT p.paymentID, p.receiptNumber, p.reservationID, p.paymentType,
            p.amount, p.currencyCode, p.amountBase, p.method, p.reference, p.paidAt
     FROM payment p
     JOIN reservation r ON r.reservationID = p.reservationID
     WHERE r.clientID = ?
     ORDER BY p.paidAt DESC`,
    [clientID],
  );

  const [currencies] = await pool.query<RowDataPacket[]>(
    `SELECT currencyCode, currencyName, exchangeRateToBase, isBase
     FROM currency
     WHERE isActive = 1
     ORDER BY isBase DESC, currencyCode ASC`,
  );

  const [invoices] = await pool.query<RowDataPacket[]>(
    `SELECT i.invoiceID, i.invoiceNumber, i.invoiceType, i.reservationID,
            i.creditsInvoiceID, i.status, i.isFinal, i.issuedAt, i.currencyCode,
            i.customerName, i.customerEmail, i.customerAddress,
            i.subtotal, i.discount, i.taxTotal, i.total, i.voidReason,
            u.username AS issuedBy,
            c.plate AS carPlate, b.brandName, mo.modelName
     FROM invoice i
     JOIN reservation r ON r.reservationID = i.reservationID
     JOIN car c ON c.carID = r.carID
     JOIN model mo ON mo.modelID = c.modelID
     JOIN brand b ON b.brandID = mo.brandID
     LEFT JOIN \`user\` u ON u.userID = i.issuedByUserID
     WHERE r.clientID = ?
     ORDER BY i.issuedAt DESC, i.invoiceID DESC`,
    [clientID],
  );

  return {
    profile,
    summary: summaryRows[0] ?? { totalRentals: 0, lifetimeSpend: 0, loyaltyDiscountPercent: 0 },
    reservations,
    verifications,
    payments,
    currencies,
    invoices,
  };
}

export async function getClientInvoiceDetail(clientID: number, invoiceID: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT i.invoiceID, i.invoiceNumber, i.invoiceType, i.reservationID,
            i.creditsInvoiceID, i.status, i.isFinal, i.issuedAt, i.currencyCode,
            i.customerName, i.customerEmail, i.customerAddress,
            i.subtotal, i.discount, i.taxTotal, i.total, i.voidReason,
            u.username AS issuedBy,
            c.plate AS carPlate, b.brandName, mo.modelName,
            r.startDate, r.endDate
     FROM invoice i
     JOIN reservation r ON r.reservationID = i.reservationID
     JOIN car c ON c.carID = r.carID
     JOIN model mo ON mo.modelID = c.modelID
     JOIN brand b ON b.brandID = mo.brandID
     LEFT JOIN \`user\` u ON u.userID = i.issuedByUserID
     WHERE i.invoiceID = ? AND r.clientID = ?
     LIMIT 1`,
    [invoiceID, clientID],
  );
  const invoice = rows[0];
  if (!invoice) {
    throw new NotFoundError('Invoice not found');
  }

  const [lines] = await pool.query<RowDataPacket[]>(
    `SELECT lineID, invoiceID, lineNo, description, quantity, unitAmount, amount, taxRatePercent, taxAmount
     FROM invoiceline
     WHERE invoiceID = ?
     ORDER BY lineNo ASC`,
    [invoiceID],
  );

  return { invoice, lines };
}

export async function updateClientUsername(
  clientID: number,
  newUsername: string,
  currentPassword: string,
): Promise<{ token: string; client: AuthClient }> {
  const [rows] = await pool.query<AuthPasswordRow[]>(
    `SELECT clientID, name, surname, email, username, password
     FROM \`client\`
     WHERE clientID = ?
     LIMIT 1`,
    [clientID],
  );
  const row = rows[0];
  if (!row || !row.password) {
    throw new NotFoundError('Client account not found');
  }

  const valid = await bcrypt.compare(currentPassword, row.password);
  if (!valid) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  const [existing] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM \`client\` WHERE username = ? AND clientID <> ? LIMIT 1`,
    [newUsername, clientID],
  );
  if (existing.length > 0) {
    throw new ConflictError('Username is already taken');
  }

  await pool.query(`UPDATE \`client\` SET username = ? WHERE clientID = ?`, [newUsername, clientID]);

  const client: AuthClient = {
    tokenType: 'client',
    clientID: row.clientID,
    username: newUsername,
    email: row.email,
    name: row.name,
    surname: row.surname,
  };

  return { token: signClientToken(client), client };
}

export async function changeClientPassword(
  clientID: number,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const [rows] = await pool.query<AuthPasswordRow[]>(
    `SELECT clientID, password FROM \`client\` WHERE clientID = ? LIMIT 1`,
    [clientID],
  );
  const row = rows[0];
  if (!row || !row.password) {
    throw new NotFoundError('Client account not found');
  }

  const valid = await bcrypt.compare(currentPassword, row.password);
  if (!valid) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await pool.query(`UPDATE \`client\` SET password = ? WHERE clientID = ?`, [passwordHash, clientID]);
}

export async function updateClientPreferences(
  clientID: number,
  bookingEmails: boolean,
): Promise<{ bookingEmails: boolean }> {
  await ensureAuthNotificationSchema();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE \`client\` SET bookingEmails = ? WHERE clientID = ?`,
    [bookingEmails ? 1 : 0, clientID],
  );
  if (res.affectedRows === 0) {
    throw new NotFoundError('Client account not found');
  }
  return { bookingEmails };
}

export async function updateClientContact(
  clientID: number,
  input: UpdateProfileInput,
): Promise<{ token: string; client: AuthClient }> {
  const [dupEmail] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM \`client\` WHERE email = ? AND clientID <> ? LIMIT 1`,
    [input.email, clientID],
  );
  if (dupEmail.length > 0) {
    throw new ConflictError('Email is already registered');
  }

  const [dupPhone] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM \`client\` WHERE phone = ? AND clientID <> ? LIMIT 1`,
    [input.phone, clientID],
  );
  if (dupPhone.length > 0) {
    throw new ConflictError('Phone number is already registered');
  }

  const updated = await withTransaction(null, async (conn) => {
    const [rows] = await conn.query<AuthPasswordRow[]>(
      `SELECT clientID, name, surname, username, addressID FROM \`client\` WHERE clientID = ? FOR UPDATE`,
      [clientID],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundError('Client account not found');
    }

    let addressID = row.addressID;
    if (addressID) {
      await conn.query(
        `UPDATE address SET street = ?, number = ?, apt = ?, zip = ?, cityID = ? WHERE addressID = ?`,
        [
          input.address.street,
          input.address.number,
          input.address.apt || null,
          input.address.zip,
          input.address.cityID,
          addressID,
        ],
      );
    } else {
      const [addrResult] = await conn.query<ResultSetHeader>(
        `INSERT INTO address (street, number, apt, zip, cityID) VALUES (?, ?, ?, ?, ?)`,
        [
          input.address.street,
          input.address.number,
          input.address.apt || null,
          input.address.zip,
          input.address.cityID,
        ],
      );
      addressID = addrResult.insertId;
    }

    await conn.query(
      `UPDATE \`client\` SET email = ?, phone = ?, addressID = ? WHERE clientID = ?`,
      [input.email, input.phone, addressID, clientID],
    );

    return row;
  });

  const client: AuthClient = {
    tokenType: 'client',
    clientID: updated.clientID,
    username: updated.username,
    email: input.email,
    name: updated.name,
    surname: updated.surname,
  };

  return { token: signClientToken(client), client };
}

function normalizeMysqlDateTime(value: string): string {
  const localMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (localMatch) {
    return `${localMatch[1]} ${localMatch[2]}:${localMatch[3] ?? '00'}`;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestError(`Invalid date/time: ${value}`);
  }
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface ClientQuoteExtraLine {
  extraID: number;
  extraName: string;
  pricingType: 'PerDay' | 'Flat';
  unitPrice: number;
  quantity: number;
  unitAmount: number;
  lineTotal: number;
}

export interface ClientQuotePromoStatus {
  code: string;
  applied: boolean;
  description: string | null;
  discountType: 'Percent' | 'Fixed' | null;
  discountValue: number | null;
  promoDiscountAmount: number;
  error: string | null;
}

export interface ClientBookingQuoteResult {
  carID: number;
  rentalDays: number;
  dailyRate: number | null;
  isAvailable: boolean;
  unavailableReason: string | null;
  dropoffLocationID: number;
  dropoffLocationName: string;
  baseRentalTotal: number;
  loyaltyDiscountPercent: number;
  loyaltyDiscountAmount: number;
  appliedDiscountSource: 'Loyalty' | 'Promo' | 'None';
  appliedDiscountPercent: number;
  appliedDiscountAmount: number;
  oneWayFee: number;
  extras: ClientQuoteExtraLine[];
  extrasTotal: number;
  taxAmount: number;
  subtotal: number;
  estimatedTotal: number;
  depositAmount: number;
  promo: ClientQuotePromoStatus | null;
}

type SqlExecutor = Pick<typeof pool, 'query'>;

async function computeClientBookingQuote(
  exec: SqlExecutor,
  clientID: number | null,
  input: ClientBookingQuoteInput,
): Promise<{
  quote: ClientBookingQuoteResult;
  carBranchID: number;
  startSql: string;
  endSql: string;
  mergedExtras: Array<{ extraID: number; quantity: number }>;
}> {
  const startSql = normalizeMysqlDateTime(input.startDate);
  const endSql = normalizeMysqlDateTime(input.endDate);

  if (startSql >= endSql) {
    throw new BadRequestError('Return date and time must be after pick-up date and time');
  }

  const [carRows] = await exec.query<RowDataPacket[]>(
    `SELECT c.carID, c.branchID, c.categoryID, c.status AS carStatus, cc.depositAmount
     FROM car c
     JOIN carcategory cc ON cc.categoryID = c.categoryID
     WHERE c.carID = ? AND c.status <> 'Inactive'`,
    [input.carID],
  );
  const car = carRows[0];
  if (!car) {
    throw new NotFoundError('Vehicle not found');
  }

  // Resolve and validate drop-off location cleanly before pricing/creation.
  let dropoffRow: RowDataPacket | undefined;
  if (input.dropoffLocationID) {
    const [dlRows] = await exec.query<RowDataPacket[]>(
      `SELECT dl.locationID, dl.locationName, dl.branchID, dl.dropoffFee, dl.isActive, br.isActive AS branchActive
       FROM dropofflocation dl
       JOIN branch br ON br.branchID = dl.branchID
       WHERE dl.locationID = ?
       LIMIT 1`,
      [input.dropoffLocationID],
    );
    dropoffRow = dlRows[0];
    if (!dropoffRow || Number(dropoffRow.isActive) !== 1 || Number(dropoffRow.branchActive) !== 1) {
      throw new BadRequestError('Selected drop-off location is not available');
    }
  } else {
    const [dlRows] = await exec.query<RowDataPacket[]>(
      `SELECT dl.locationID, dl.locationName, dl.branchID, dl.dropoffFee
       FROM dropofflocation dl
       JOIN branch br ON br.branchID = dl.branchID
       WHERE dl.isActive = 1 AND br.isActive = 1
       ORDER BY (dl.branchID = ?) DESC, dl.locationID ASC
       LIMIT 1`,
      [car.branchID],
    );
    dropoffRow = dlRows[0];
    if (!dropoffRow) {
      throw new BadRequestError('No active drop-off location available');
    }
  }

  const [pricingRows] = await exec.query<RowDataPacket[]>(
    `SELECT fn_calculate_price(?, ?, ?) AS baseTotal,
            COALESCE(fn_get_daily_rate(?, DATE(?)), fn_get_daily_rate(?, CURDATE())) AS dailyRate,
            fn_is_car_available(?, ?, ?, NULL) AS isSlotAvailable,
            fn_car_check(?, ?) AS carCheckError,
            ${clientID !== null ? 'fn_loyalty_percent(?)' : '0'} AS loyaltyPercent,
            GREATEST(1, CEIL(TIMESTAMPDIFF(SECOND, ?, ?) / 86400)) AS rentalDays`,
    clientID !== null
      ? [
          input.carID,
          startSql,
          endSql,
          input.carID,
          startSql,
          input.carID,
          input.carID,
          startSql,
          endSql,
          input.carID,
          endSql,
          clientID,
          startSql,
          endSql,
        ]
      : [
          input.carID,
          startSql,
          endSql,
          input.carID,
          startSql,
          input.carID,
          input.carID,
          startSql,
          endSql,
          input.carID,
          endSql,
          startSql,
          endSql,
        ],
  );
  const pricing = pricingRows[0];
  if (!pricing || pricing.baseTotal === null) {
    throw new BadRequestError('No daily rate defined for this car for the selected period');
  }

  let isAvailable = true;
  let unavailableReason: string | null = null;
  if (String(car.carStatus) !== 'Available') {
    isAvailable = false;
    unavailableReason = 'Car is not available for reservation (maintenance or inactive)';
  } else if (pricing.carCheckError) {
    isAvailable = false;
    unavailableReason = String(pricing.carCheckError);
  } else if (Number(pricing.isSlotAvailable) !== 1) {
    isAvailable = false;
    unavailableReason = 'Car is already reserved for the selected period';
  }

  const dailyRate = pricing.dailyRate !== null ? roundCurrency(Number(pricing.dailyRate)) : null;
  const baseRentalTotal = roundCurrency(Number(pricing.baseTotal));
  const rentalDays = Math.max(1, Number(pricing.rentalDays ?? 1));
  const loyaltyDiscountPercent = roundCurrency(Number(pricing.loyaltyPercent ?? 0));
  const loyaltyDiscountAmount = Math.min(
    baseRentalTotal,
    roundCurrency((baseRentalTotal * loyaltyDiscountPercent) / 100),
  );

  // Merge duplicate extra selections cleanly and verify each is active.
  const quantityByExtra = new Map<number, number>();
  for (const item of input.extras ?? []) {
    quantityByExtra.set(item.extraID, (quantityByExtra.get(item.extraID) ?? 0) + item.quantity);
  }
  const mergedExtras = Array.from(quantityByExtra.entries()).map(([extraID, quantity]) => {
    if (quantity > 20) {
      throw new BadRequestError('Maximum quantity per extra is 20');
    }
    return { extraID, quantity };
  });

  const quotedExtras: ClientQuoteExtraLine[] = [];
  if (mergedExtras.length > 0) {
    const extraIDs = mergedExtras.map((e) => e.extraID);
    const [extraRows] = await exec.query<RowDataPacket[]>(
      `SELECT extraID, extraName, pricingType, unitPrice, isActive
       FROM rentalextra
       WHERE extraID IN (${extraIDs.map(() => '?').join(', ')})`,
      extraIDs,
    );
    const extraById = new Map<number, RowDataPacket>();
    for (const row of extraRows) {
      extraById.set(Number(row.extraID), row);
    }

    for (const reqExtra of mergedExtras) {
      const dbExtra = extraById.get(reqExtra.extraID);
      if (!dbExtra || Number(dbExtra.isActive) !== 1) {
        throw new BadRequestError('One or more selected rental extras are not available');
      }
      const pricingType = dbExtra.pricingType === 'Flat' ? 'Flat' : 'PerDay';
      const unitPrice = roundCurrency(Number(dbExtra.unitPrice));
      const unitAmount = pricingType === 'PerDay' ? roundCurrency(unitPrice * rentalDays) : unitPrice;
      const lineTotal = roundCurrency(unitAmount * reqExtra.quantity);
      quotedExtras.push({
        extraID: reqExtra.extraID,
        extraName: String(dbExtra.extraName),
        pricingType,
        unitPrice,
        quantity: reqExtra.quantity,
        unitAmount,
        lineTotal,
      });
    }
  }

  const extrasTotal = roundCurrency(quotedExtras.reduce((sum, item) => sum + item.lineTotal, 0));

  // Evaluate promo code using the exact rules enforced by sp_apply_promo.
  let promoStatus: ClientQuotePromoStatus | null = null;
  let appliedDiscountSource: 'Loyalty' | 'Promo' | 'None' =
    loyaltyDiscountAmount > 0 ? 'Loyalty' : 'None';
  let appliedDiscountPercent = loyaltyDiscountAmount > 0 ? loyaltyDiscountPercent : 0;
  let appliedDiscountAmount = loyaltyDiscountAmount;

  if (input.promoCode && clientID !== null) {
    const code = input.promoCode.trim().toUpperCase();
    const [promoRows] = await exec.query<RowDataPacket[]>(
      `SELECT promoCodeID, code, description, discountType, discountValue,
              minDays, maxUses, categoryID, isActive,
              (CURDATE() BETWEEN validFrom AND validTo) AS isWithinDates,
              (SELECT COUNT(*) FROM reservation r WHERE r.promoCodeID = promocode.promoCodeID AND r.status <> 'Cancelled') AS usedCount
       FROM promocode
       WHERE UPPER(code) = ?
       LIMIT 1`,
      [code],
    );
    const promo = promoRows[0];
    let error: string | null = null;
    let promoDiscountAmount = 0;

    if (!promo || Number(promo.isActive) !== 1) {
      error = `Promo code "${code}" is invalid or inactive`;
    } else if (Number(promo.isWithinDates) !== 1) {
      error = `Promo code "${code}" has expired or is not active yet`;
    } else if (rentalDays < Number(promo.minDays)) {
      error = `Promo code "${code}" requires at least ${promo.minDays} rental day(s)`;
    } else if (promo.categoryID !== null && Number(promo.categoryID) !== Number(car.categoryID)) {
      error = `Promo code "${code}" is not valid for this vehicle category`;
    } else if (promo.maxUses !== null && Number(promo.usedCount) >= Number(promo.maxUses)) {
      error = `Promo code "${code}" has reached its usage limit`;
    } else {
      const val = Number(promo.discountValue);
      promoDiscountAmount =
        promo.discountType === 'Percent'
          ? roundCurrency((baseRentalTotal * val) / 100)
          : Math.min(roundCurrency(val), baseRentalTotal);

      if (promoDiscountAmount <= loyaltyDiscountAmount) {
        error = `Your ${loyaltyDiscountPercent}% loyalty discount (€${loyaltyDiscountAmount.toFixed(2)}) is already equal to or better than this promo code (€${promoDiscountAmount.toFixed(2)})`;
      } else {
        appliedDiscountSource = 'Promo';
        appliedDiscountPercent = promo.discountType === 'Percent' ? roundCurrency(val) : 0;
        appliedDiscountAmount = promoDiscountAmount;
      }
    }

    promoStatus = {
      code: promo ? String(promo.code) : code,
      applied: error === null,
      description: promo?.description ? String(promo.description) : null,
      discountType: promo ? (promo.discountType as 'Percent' | 'Fixed') : null,
      discountValue: promo ? roundCurrency(Number(promo.discountValue)) : null,
      promoDiscountAmount,
      error,
    };
  }

  const dropoffBranchID = Number(dropoffRow.branchID);
  const rawDropoffFee = roundCurrency(Number(dropoffRow.dropoffFee ?? 0));
  const oneWayFee = dropoffBranchID !== Number(car.branchID) && rawDropoffFee > 0 ? rawDropoffFee : 0;

  // Compute tax matching view_reservationbalance per-category rules.
  const [taxRows] = await exec.query<RowDataPacket[]>(
    `SELECT appliesTo, ratePercent
     FROM taxrule
     WHERE appliesTo IN ('Rental', 'OneWay', 'Extra')`,
  );
  const taxRates = new Map<string, number>();
  for (const row of taxRows) {
    taxRates.set(String(row.appliesTo), Number(row.ratePercent ?? 0));
  }
  const rentalRate = taxRates.get('Rental') ?? 0;
  const oneWayRate = taxRates.get('OneWay') ?? 0;
  const extraRate = taxRates.get('Extra') ?? 0;

  const rentalTax =
    roundCurrency((baseRentalTotal * rentalRate) / 100) -
    roundCurrency((appliedDiscountAmount * rentalRate) / 100);
  const oneWayTax = roundCurrency((oneWayFee * oneWayRate) / 100);
  const extrasTax = quotedExtras.reduce(
    (sum, item) => roundCurrency(sum + roundCurrency((item.lineTotal * extraRate) / 100)),
    0,
  );
  const taxAmount = roundCurrency(rentalTax + oneWayTax + extrasTax);

  const rentalAfterDiscount = roundCurrency(baseRentalTotal - appliedDiscountAmount);
  const subtotal = roundCurrency(rentalAfterDiscount + oneWayFee + extrasTotal);
  const estimatedTotal = roundCurrency(subtotal + taxAmount);
  const depositAmount = roundCurrency(Number(car.depositAmount ?? 0));

  return {
    quote: {
      carID: input.carID,
      rentalDays,
      dailyRate,
      isAvailable,
      unavailableReason,
      dropoffLocationID: Number(dropoffRow.locationID),
      dropoffLocationName: String(dropoffRow.locationName),
      baseRentalTotal,
      loyaltyDiscountPercent,
      loyaltyDiscountAmount,
      appliedDiscountSource,
      appliedDiscountPercent,
      appliedDiscountAmount,
      oneWayFee,
      extras: quotedExtras,
      extrasTotal,
      taxAmount,
      subtotal,
      estimatedTotal,
      depositAmount,
      promo: promoStatus,
    },
    carBranchID: Number(car.branchID),
    startSql,
    endSql,
    mergedExtras,
  };
}

export async function getPublicBookingQuote(
  input: ClientBookingQuoteInput,
): Promise<ClientBookingQuoteResult> {
  const { quote } = await computeClientBookingQuote(pool, null, input);
  return quote;
}

export async function getClientBookingQuote(
  clientID: number,
  input: ClientBookingQuoteInput,
): Promise<ClientBookingQuoteResult> {
  const { quote } = await computeClientBookingQuote(pool, clientID, input);
  return quote;
}

export async function createClientReservation(clientID: number, input: CreateClientReservationInput) {
  const created = await withDbSession(null, async (conn) => {
    // Pre-validate dates, car, drop-off location, availability, extras, and promo code BEFORE
    // sp_create_reservation commits the new reservation row, so invalid requests never leave orphans.
    const { quote, carBranchID, startSql, endSql, mergedExtras } = await computeClientBookingQuote(
      conn,
      clientID,
      input,
    );

    if (!quote.isAvailable) {
      throw new BadRequestError(quote.unavailableReason ?? 'Vehicle is not available for the selected period');
    }

    if (input.promoCode && quote.promo && !quote.promo.applied) {
      throw new BadRequestError(quote.promo.error ?? 'Promo code could not be applied');
    }

    await conn.query('CALL sp_create_reservation(?, ?, ?, ?, ?, ?, @p_reservationID)', [
      clientID,
      input.carID,
      startSql,
      endSql,
      carBranchID,
      quote.dropoffLocationID,
    ]);
    const [[outRow]] = await conn.query<RowDataPacket[]>('SELECT @p_reservationID AS reservationID');
    const reservationID = Number(outRow?.reservationID);

    if (quote.promo?.applied) {
      await conn.query('CALL sp_apply_promo(?, ?)', [reservationID, quote.promo.code]);
    }

    for (const extra of mergedExtras) {
      await conn.query('CALL sp_add_extra(?, ?, ?)', [reservationID, extra.extraID, extra.quantity]);
    }

    return {
      reservationID,
      estimatedTotal: quote.estimatedTotal,
      appliedDiscountAmount: quote.appliedDiscountAmount,
      extrasTotal: quote.extrasTotal,
    };
  });

  await notifyReservationCreated(created.reservationID);
  return created;
}

export async function cancelClientReservation(
  clientID: number,
  reservationID: number,
  reason: string,
) {
  return withDbSession(null, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT reservationID, status FROM reservation WHERE reservationID = ? AND clientID = ? LIMIT 1`,
      [reservationID, clientID],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundError('Reservation not found');
    }
    if (row.status !== 'Pending') {
      throw new BadRequestError('Only pending reservations can be cancelled');
    }
    await conn.query('CALL sp_cancel_reservation(?, ?)', [reservationID, reason]);
    return { ok: true, reservationID };
  });
}

export async function payClientReservation(
  clientID: number,
  reservationID: number,
  input: PayClientReservationInput,
) {
  const roundedAmount = roundCurrency(input.amount);
  if (roundedAmount <= 0) {
    throw new BadRequestError('Payment amount must be at least 0.01');
  }

  return withDbSession(null, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT r.reservationID, r.status, r.confirmedAt,
              COALESCE(vb.totalDue, r.totalPrice, 0) AS totalDue,
              COALESCE(vb.paid, 0) AS paid,
              COALESCE(vb.balance, r.totalPrice, 0) AS balance,
              COALESCE(vb.depositRequired, r.depositAmount, 0) AS depositRequired,
              COALESCE(vb.depositHeld, 0) AS depositHeld
       FROM reservation r
       LEFT JOIN view_reservationbalance vb ON vb.reservationID = r.reservationID
       WHERE r.reservationID = ? AND r.clientID = ?
       LIMIT 1`,
      [reservationID, clientID],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundError('Reservation not found');
    }
    if (row.status === 'Cancelled') {
      throw new BadRequestError('Cancelled reservations cannot accept online payments');
    }
    if (row.status === 'Pending' && !row.confirmedAt) {
      throw new BadRequestError('Online payment opens after an administrator confirms your reservation');
    }

    const [currRows] = await conn.query<RowDataPacket[]>(
      input.currencyCode
        ? `SELECT currencyCode, exchangeRateToBase, isActive FROM currency WHERE currencyCode = ? LIMIT 1`
        : `SELECT currencyCode, exchangeRateToBase, isActive FROM currency WHERE isBase = 1 LIMIT 1`,
      input.currencyCode ? [input.currencyCode] : [],
    );
    const curr = currRows[0];
    if (!curr || Number(curr.isActive) !== 1) {
      throw new BadRequestError('Selected currency is not active');
    }
    const currencyCode = String(curr.currencyCode);
    const amountBase = roundCurrency(roundedAmount * Number(curr.exchangeRateToBase));

    if (input.paymentType === 'Deposit') {
      if (row.status === 'Completed') {
        throw new BadRequestError('Security deposit cannot be paid after rental completion');
      }
      const remainingDeposit = roundCurrency(
        Number(row.depositRequired ?? 0) - Number(row.depositHeld ?? 0),
      );
      if (remainingDeposit <= 0) {
        throw new BadRequestError('Security deposit is already covered for this reservation');
      }
      if (amountBase > remainingDeposit + 0.01) {
        throw new BadRequestError(
          `Online deposit cannot exceed remaining deposit required (€${remainingDeposit.toFixed(2)})`,
        );
      }
    } else {
      const remainingBalance = roundCurrency(Number(row.balance ?? 0));
      if (remainingBalance <= 0) {
        throw new BadRequestError('Reservation balance is already paid in full');
      }
      if (amountBase > remainingBalance + 0.01) {
        throw new BadRequestError(
          `Online payment cannot exceed remaining balance due (€${remainingBalance.toFixed(2)})`,
        );
      }
    }

    const refToken = Date.now().toString(36).toUpperCase();
    const reference =
      input.method === 'Card'
        ? `ONLINE-CARD-${input.cardLast4 ?? 'XXXX'}-${refToken}`
        : `ONLINE-SEPA-${(input.bankReference || refToken).replace(/[^A-Za-z0-9-_]/g, '').slice(0, 28) || refToken}`;

    await conn.query('CALL sp_record_payment_ccy(?, ?, ?, ?, ?, ?, @p_paymentID)', [
      reservationID,
      input.paymentType,
      roundedAmount,
      currencyCode,
      input.method,
      reference,
    ]);
    const [[outRow]] = await conn.query<RowDataPacket[]>('SELECT @p_paymentID AS paymentID');
    const paymentID = Number(outRow?.paymentID);

    const [paymentRows] = await conn.query<RowDataPacket[]>(
      `SELECT paymentID, receiptNumber, reservationID, paymentType,
              amount, currencyCode, amountBase, method, reference, paidAt
       FROM payment
       WHERE paymentID = ?
       LIMIT 1`,
      [paymentID],
    );
    const [balanceRows] = await conn.query<RowDataPacket[]>(
      `SELECT totalDue, paid, balance, depositRequired, depositHeld, paymentStatus
       FROM view_reservationbalance
       WHERE reservationID = ?
       LIMIT 1`,
      [reservationID],
    );

    return {
      payment: paymentRows[0],
      balanceSummary: balanceRows[0] ?? null,
    };
  });
}

export async function requestClientDateChange(
  clientID: number,
  reservationID: number,
  input: RequestDateChangeInput,
) {
  const reqStartSql = normalizeMysqlDateTime(input.startDate);
  const reqEndSql = normalizeMysqlDateTime(input.endDate);

  return withDbSession(null, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT reservationID, carID, status,
              DATE_FORMAT(startDate, '%Y-%m-%d %H:%i:%s') AS currentStart
       FROM reservation
       WHERE reservationID = ? AND clientID = ?
       LIMIT 1`,
      [reservationID, clientID],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundError('Reservation not found');
    }
    if (row.status !== 'Pending' && row.status !== 'Active') {
      throw new BadRequestError('Date changes can only be requested for Pending or Active reservations');
    }

    const effectiveStart = row.status === 'Active' ? (row.currentStart as string) : reqStartSql;
    if (new Date(reqEndSql.replace(' ', 'T')) <= new Date(effectiveStart.replace(' ', 'T'))) {
      throw new BadRequestError('Return date and time must be after pick-up');
    }

    const [invRows] = await conn.query<RowDataPacket[]>(
      `SELECT 1 FROM invoice WHERE activeKey = ? LIMIT 1`,
      [reservationID],
    );
    if (invRows.length > 0) {
      throw new BadRequestError('An invoice has already been issued; please contact the branch to change dates');
    }

    const [[availRow]] = await conn.query<RowDataPacket[]>(
      `SELECT fn_is_car_available(?, ?, ?, ?) AS available,
              fn_calculate_price(?, ?, ?) AS estimatedPrice`,
      [row.carID, effectiveStart, reqEndSql, reservationID, row.carID, effectiveStart, reqEndSql],
    );
    if (Number(availRow?.available ?? 0) !== 1) {
      throw new BadRequestError('The vehicle is not available for those requested dates');
    }
    if (availRow?.estimatedPrice === null || availRow?.estimatedPrice === undefined) {
      throw new BadRequestError('No daily pricing is defined for the requested period');
    }

    await conn.query(
      `UPDATE reservation
       SET requestedStartDate = ?,
           requestedEndDate = ?,
           dateChangeStatus = 'Pending',
           dateChangeReason = ?,
           dateChangeRequestedAt = NOW(),
           dateChangeNote = NULL
       WHERE reservationID = ? AND clientID = ?`,
      [effectiveStart, reqEndSql, input.reason?.trim() || null, reservationID, clientID],
    );

    return {
      ok: true,
      reservationID,
      requestedStartDate: effectiveStart,
      requestedEndDate: reqEndSql,
      estimatedPrice: Number(availRow.estimatedPrice),
    };
  });
}

export async function submitClientVerification(
  clientID: number,
  input: SubmitClientVerificationInput,
) {
  return withDbSession(null, async (conn) => {
    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO verification
         (clientID, documentID, documentCountryID, documentType, attribute, issueDate, expiryDate, fileReference, isVerified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        clientID,
        input.documentID,
        input.documentCountryID,
        input.documentType,
        input.attribute || null,
        input.issueDate || null,
        input.expiryDate || null,
        input.fileReference || null,
      ],
    );
    return { verificationID: res.insertId };
  });
}

export async function deleteClientPendingVerification(clientID: number, verificationID: number) {
  return withDbSession(null, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT verificationID, isVerified FROM verification WHERE verificationID = ? AND clientID = ?',
      [verificationID, clientID],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundError('Verification document not found');
    }
    if (Number(row.isVerified) === 1) {
      throw new BadRequestError('Verified documents cannot be deleted by client');
    }
    await conn.query('DELETE FROM verification WHERE verificationID = ? AND clientID = ?', [
      verificationID,
      clientID,
    ]);
  });
}
