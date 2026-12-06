import nodemailer, { type Transporter } from 'nodemailer';
import type { RowDataPacket } from 'mysql2/promise';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { ensureAuthNotificationSchema } from '../../db/schemaUpdates.js';

export type EmailRecipientType = 'client' | 'staff';
export type EmailDeliveryStatus = 'sent' | 'logged' | 'skipped_opt_out' | 'failed';

export interface SendEmailInput {
  recipientEmail: string;
  recipientType: EmailRecipientType;
  recipientID: number | null;
  eventType: string;
  subject: string;
  heading: string;
  greeting: string;
  paragraphs: string[];
  actionLabel?: string;
  actionUrl?: string;
  footerNote?: string;
  /** Security emails (such as password resets) ignore client bookingEmails opt-out. */
  isSecurityCritical?: boolean;
  relatedEntityType?: string | null;
  relatedEntityID?: number | null;
}

interface ReservationEmailContextRow extends RowDataPacket {
  reservationID: number;
  clientID: number;
  clientName: string;
  clientSurname: string;
  clientEmail: string;
  bookingEmails: number;
  startDate: Date | string;
  endDate: Date | string;
  totalPrice: number | null;
  plate: string;
  brandName: string;
  modelName: string;
  pickupBranch: string;
  dropoffPlace: string;
}

interface VerificationEmailContextRow extends RowDataPacket {
  verificationID: number;
  clientID: number;
  clientName: string;
  clientSurname: string;
  clientEmail: string;
  bookingEmails: number;
  documentType: string;
  documentID: string;
}

let cachedTransporter: Transporter | null | undefined;

function getSmtpTransporter(): Transporter | null {
  if (cachedTransporter !== undefined) {
    return cachedTransporter;
  }
  if (!env.smtp.host) {
    cachedTransporter = null;
    return null;
  }
  cachedTransporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    ...(env.smtp.user
      ? {
          auth: {
            user: env.smtp.user,
            pass: env.smtp.pass,
          },
        }
      : {}),
  });
  return cachedTransporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTimeHuman(value: Date | string | null | undefined): string {
  if (!value) return 'N/A';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function renderEmailContent(input: SendEmailInput): { bodyText: string; bodyHtml: string } {
  const textParts = [
    input.greeting,
    '',
    ...input.paragraphs,
  ];
  if (input.actionLabel && input.actionUrl) {
    textParts.push('', `${input.actionLabel}: ${input.actionUrl}`);
  }
  if (input.footerNote) {
    textParts.push('', input.footerNote);
  }
  textParts.push('', '— RentACar Team');
  const bodyText = textParts.join('\n');

  const safeParagraphs = input.paragraphs
    .map((p) => `<p style="margin:0 0 14px 0;color:#334155;font-size:15px;line-height:1.6;">${escapeHtml(p)}</p>`)
    .join('');

  const safeAction =
    input.actionLabel && input.actionUrl
      ? `<p style="margin:24px 0;"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px;">${escapeHtml(input.actionLabel)}</a></p>
         <p style="margin:0 0 14px 0;color:#64748b;font-size:12px;word-break:break-all;">Or open this link: ${escapeHtml(input.actionUrl)}</p>`
      : '';

  const safeFooter = input.footerNote
    ? `<p style="margin:18px 0 0 0;padding-top:16px;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px;line-height:1.5;">${escapeHtml(input.footerNote)}</p>`
    : '';

  const bodyHtml = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:28px;">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#2563eb;margin-bottom:8px;">RentACar Notifications</div>
      <h1 style="margin:0 0 18px 0;color:#0f172a;font-size:20px;line-height:1.3;">${escapeHtml(input.heading)}</h1>
      <p style="margin:0 0 14px 0;color:#0f172a;font-size:15px;font-weight:600;">${escapeHtml(input.greeting)}</p>
      ${safeParagraphs}
      ${safeAction}
      ${safeFooter}
      <p style="margin:18px 0 0 0;color:#94a3b8;font-size:12px;">RentACar Fleet &amp; Customer Operations</p>
    </div>
  </body>
</html>`;

  return { bodyText, bodyHtml };
}

async function persistEmailLog(params: {
  recipientEmail: string;
  recipientType: EmailRecipientType;
  recipientID: number | null;
  eventType: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  deliveryStatus: EmailDeliveryStatus;
  providerMessageId?: string | null;
  errorMessage?: string | null;
  relatedEntityType?: string | null;
  relatedEntityID?: number | null;
}): Promise<void> {
  await ensureAuthNotificationSchema();
  await pool.query(
    `INSERT INTO emaillog
      (recipientEmail, recipientType, recipientID, eventType, subject, bodyText, bodyHtml,
       deliveryStatus, providerMessageId, errorMessage, relatedEntityType, relatedEntityID)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      params.recipientEmail,
      params.recipientType,
      params.recipientID,
      params.eventType,
      params.subject,
      params.bodyText,
      params.bodyHtml,
      params.deliveryStatus,
      params.providerMessageId ?? null,
      params.errorMessage ? params.errorMessage.slice(0, 500) : null,
      params.relatedEntityType ?? null,
      params.relatedEntityID ?? null,
    ],
  );
}

/**
 * Dispatches a transactional email via configured SMTP or records it into the `emaillog` outbox
 * fallback when SMTP is not configured. Failures are logged and never propagate to break business flows.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<EmailDeliveryStatus> {
  const { bodyText, bodyHtml } = renderEmailContent(input);

  try {
    await ensureAuthNotificationSchema();

    if (input.recipientType === 'client' && input.recipientID && !input.isSecurityCritical) {
      const [prefRows] = await pool.query<RowDataPacket[]>(
        `SELECT bookingEmails FROM \`client\` WHERE clientID = ? LIMIT 1`,
        [input.recipientID],
      );
      if (prefRows[0] && Number(prefRows[0].bookingEmails) === 0) {
        await persistEmailLog({
          recipientEmail: input.recipientEmail,
          recipientType: input.recipientType,
          recipientID: input.recipientID,
          eventType: input.eventType,
          subject: input.subject,
          bodyText,
          bodyHtml,
          deliveryStatus: 'skipped_opt_out',
          relatedEntityType: input.relatedEntityType,
          relatedEntityID: input.relatedEntityID,
        });
        return 'skipped_opt_out';
      }
    }

    const transporter = getSmtpTransporter();
    if (!transporter) {
      await persistEmailLog({
        recipientEmail: input.recipientEmail,
        recipientType: input.recipientType,
        recipientID: input.recipientID,
        eventType: input.eventType,
        subject: input.subject,
        bodyText,
        bodyHtml,
        deliveryStatus: 'logged',
        relatedEntityType: input.relatedEntityType,
        relatedEntityID: input.relatedEntityID,
      });
      if (env.nodeEnv !== 'test') {
        console.info(`[MAILER:logged] To=${input.recipientEmail} Event=${input.eventType} Subject="${input.subject}"`);
      }
      return 'logged';
    }

    const info = await transporter.sendMail({
      from: env.smtp.from,
      to: input.recipientEmail,
      subject: input.subject,
      text: bodyText,
      html: bodyHtml,
    });

    await persistEmailLog({
      recipientEmail: input.recipientEmail,
      recipientType: input.recipientType,
      recipientID: input.recipientID,
      eventType: input.eventType,
      subject: input.subject,
      bodyText,
      bodyHtml,
      deliveryStatus: 'sent',
      providerMessageId: info.messageId ?? null,
      relatedEntityType: input.relatedEntityType,
      relatedEntityID: input.relatedEntityID,
    });
    return 'sent';
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown email dispatch error';
    try {
      await persistEmailLog({
        recipientEmail: input.recipientEmail,
        recipientType: input.recipientType,
        recipientID: input.recipientID,
        eventType: input.eventType,
        subject: input.subject,
        bodyText,
        bodyHtml,
        deliveryStatus: 'failed',
        errorMessage: message,
        relatedEntityType: input.relatedEntityType,
        relatedEntityID: input.relatedEntityID,
      });
    } catch {
      // Never let outbox logging errors disrupt caller transactions.
    }
    if (env.nodeEnv !== 'test') {
      console.error(`[MAILER:failed] To=${input.recipientEmail} Event=${input.eventType}: ${message}`);
    }
    return 'failed';
  }
}

export async function sendPasswordResetEmail(params: {
  accountType: EmailRecipientType;
  accountID: number;
  recipientEmail: string;
  displayName: string;
  resetUrl: string;
  expiresMinutes: number;
}): Promise<EmailDeliveryStatus> {
  const portalName = params.accountType === 'staff' ? 'RentACar Business POS' : 'RentACar Client Portal';
  return sendTransactionalEmail({
    recipientEmail: params.recipientEmail,
    recipientType: params.accountType,
    recipientID: params.accountID,
    eventType: 'password_reset',
    subject: `Reset your ${portalName} password`,
    heading: `Password reset for ${portalName}`,
    greeting: `Hello ${params.displayName},`,
    paragraphs: [
      `We received a request to reset the password for your ${portalName} account.`,
      `Use the button below to choose a new password. For your security, this single-use link expires in ${params.expiresMinutes} minutes.`,
      `If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.`,
    ],
    actionLabel: 'Reset Password',
    actionUrl: params.resetUrl,
    footerNote: `Requested for account #${params.accountID}. Do not share this reset link with anyone.`,
    isSecurityCritical: true,
    relatedEntityType: params.accountType,
    relatedEntityID: params.accountID,
  });
}

async function loadReservationEmailContext(reservationID: number): Promise<ReservationEmailContextRow | null> {
  const [rows] = await pool.query<ReservationEmailContextRow[]>(
    `SELECT r.reservationID, r.clientID, r.startDate, r.endDate, r.totalPrice,
            cl.name AS clientName, cl.surname AS clientSurname, cl.email AS clientEmail,
            COALESCE(cl.bookingEmails, 1) AS bookingEmails,
            c.plate, b.brandName, mo.modelName,
            pb.branchName AS pickupBranch,
            COALESCE(dl.locationName, pb.branchName) AS dropoffPlace
     FROM reservation r
     JOIN \`client\` cl ON cl.clientID = r.clientID
     JOIN car c ON c.carID = r.carID
     JOIN model mo ON mo.modelID = c.modelID
     JOIN brand b ON b.brandID = mo.brandID
     JOIN branch pb ON pb.branchID = r.pickupBranchID
     LEFT JOIN dropofflocation dl ON dl.locationID = r.dropoffLocationID
     WHERE r.reservationID = ?
     LIMIT 1`,
    [reservationID],
  );
  return rows[0] ?? null;
}

export async function notifyReservationCreated(reservationID: number): Promise<void> {
  const ctx = await loadReservationEmailContext(reservationID);
  if (!ctx || !ctx.clientEmail) return;
  const totalStr = ctx.totalPrice !== null ? `€${Number(ctx.totalPrice).toFixed(2)}` : 'Pending calculation';
  await sendTransactionalEmail({
    recipientEmail: ctx.clientEmail,
    recipientType: 'client',
    recipientID: ctx.clientID,
    eventType: 'reservation_created',
    subject: `Reservation #${ctx.reservationID} received (${ctx.brandName} ${ctx.modelName})`,
    heading: `Reservation #${ctx.reservationID} Received`,
    greeting: `Hello ${ctx.clientName} ${ctx.clientSurname},`,
    paragraphs: [
      `Thank you for booking with RentACar. Your reservation request for ${ctx.brandName} ${ctx.modelName} (${ctx.plate}) has been submitted and is awaiting administrator confirmation.`,
      `Pick-up: ${formatDateTimeHuman(ctx.startDate)} at ${ctx.pickupBranch}. Return: ${formatDateTimeHuman(ctx.endDate)} at ${ctx.dropoffPlace}.`,
      `Estimated total: ${totalStr}. Once confirmed by an administrator, online deposit & balance payment will open in your Client Portal.`,
    ],
    actionLabel: 'View My Reservations',
    actionUrl: `${env.portals.clientUrl}/account`,
    relatedEntityType: 'reservation',
    relatedEntityID: ctx.reservationID,
  });
}

export async function notifyReservationConfirmed(reservationID: number): Promise<void> {
  const ctx = await loadReservationEmailContext(reservationID);
  if (!ctx || !ctx.clientEmail) return;
  await sendTransactionalEmail({
    recipientEmail: ctx.clientEmail,
    recipientType: 'client',
    recipientID: ctx.clientID,
    eventType: 'reservation_confirmed',
    subject: `Reservation #${ctx.reservationID} confirmed — ready for pick-up prep`,
    heading: `Reservation #${ctx.reservationID} Confirmed`,
    greeting: `Hello ${ctx.clientName} ${ctx.clientSurname},`,
    paragraphs: [
      `Good news! Your reservation for ${ctx.brandName} ${ctx.modelName} (${ctx.plate}) has been confirmed by our team.`,
      `Pick-up: ${formatDateTimeHuman(ctx.startDate)} at ${ctx.pickupBranch}. Return: ${formatDateTimeHuman(ctx.endDate)} at ${ctx.dropoffPlace}.`,
      `You can now complete any remaining security deposit or payment online from your account before pick-up.`,
    ],
    actionLabel: 'Manage Reservation',
    actionUrl: `${env.portals.clientUrl}/account`,
    relatedEntityType: 'reservation',
    relatedEntityID: ctx.reservationID,
  });
}

export async function notifyReservationDeclined(reservationID: number, reason: string): Promise<void> {
  const ctx = await loadReservationEmailContext(reservationID);
  if (!ctx || !ctx.clientEmail) return;
  await sendTransactionalEmail({
    recipientEmail: ctx.clientEmail,
    recipientType: 'client',
    recipientID: ctx.clientID,
    eventType: 'reservation_declined',
    subject: `Reservation #${ctx.reservationID} could not be approved`,
    heading: `Reservation #${ctx.reservationID} Declined`,
    greeting: `Hello ${ctx.clientName} ${ctx.clientSurname},`,
    paragraphs: [
      `Unfortunately, your pending reservation for ${ctx.brandName} ${ctx.modelName} (${ctx.plate}) (${formatDateTimeHuman(ctx.startDate)} – ${formatDateTimeHuman(ctx.endDate)}) could not be confirmed.`,
      `Reason provided: ${reason}`,
      `No cancellation fee has been charged. You can browse available vehicles in the Client Portal at any time.`,
    ],
    actionLabel: 'Browse Available Cars',
    actionUrl: `${env.portals.clientUrl}/`,
    relatedEntityType: 'reservation',
    relatedEntityID: ctx.reservationID,
  });
}

export async function notifyDateChangeDecision(
  reservationID: number,
  decision: 'Approved' | 'Rejected',
  note?: string | null,
): Promise<void> {
  const ctx = await loadReservationEmailContext(reservationID);
  if (!ctx || !ctx.clientEmail) return;
  const approved = decision === 'Approved';
  await sendTransactionalEmail({
    recipientEmail: ctx.clientEmail,
    recipientType: 'client',
    recipientID: ctx.clientID,
    eventType: approved ? 'date_change_approved' : 'date_change_rejected',
    subject: `Reservation #${ctx.reservationID} date-change request ${approved ? 'approved' : 'declined'}`,
    heading: `Date-Change Request ${approved ? 'Approved' : 'Declined'}`,
    greeting: `Hello ${ctx.clientName} ${ctx.clientSurname},`,
    paragraphs: [
      approved
        ? `Your requested date modification for reservation #${ctx.reservationID} (${ctx.brandName} ${ctx.modelName}) has been approved.`
        : `Your requested date modification for reservation #${ctx.reservationID} (${ctx.brandName} ${ctx.modelName}) was declined.`,
      `Current schedule: ${formatDateTimeHuman(ctx.startDate)} to ${formatDateTimeHuman(ctx.endDate)}.`,
      ...(note ? [`Administrator note: ${note}`] : []),
    ],
    actionLabel: 'View Reservation',
    actionUrl: `${env.portals.clientUrl}/account`,
    relatedEntityType: 'reservation',
    relatedEntityID: ctx.reservationID,
  });
}

export async function notifyVerificationDecision(
  verificationID: number,
  decision: 'Approved' | 'Rejected',
  reason?: string | null,
): Promise<void> {
  const [rows] = await pool.query<VerificationEmailContextRow[]>(
    `SELECT v.verificationID, v.clientID, v.documentType, v.documentID,
            cl.name AS clientName, cl.surname AS clientSurname, cl.email AS clientEmail,
            COALESCE(cl.bookingEmails, 1) AS bookingEmails
     FROM verification v
     JOIN \`client\` cl ON cl.clientID = v.clientID
     WHERE v.verificationID = ?
     LIMIT 1`,
    [verificationID],
  );
  const ctx = rows[0];
  if (!ctx || !ctx.clientEmail) return;
  const approved = decision === 'Approved';
  await sendTransactionalEmail({
    recipientEmail: ctx.clientEmail,
    recipientType: 'client',
    recipientID: ctx.clientID,
    eventType: approved ? 'verification_approved' : 'verification_rejected',
    subject: `Verification document ${approved ? 'approved' : 'requires attention'} (${ctx.documentType})`,
    heading: approved ? 'Identity Document Verified' : 'Document Verification Update',
    greeting: `Hello ${ctx.clientName} ${ctx.clientSurname},`,
    paragraphs: [
      approved
        ? `Your submitted ${ctx.documentType} (${ctx.documentID}) has been verified and approved by our staff.`
        : `Your submitted ${ctx.documentType} (${ctx.documentID}) was not approved during review.`,
      ...(reason && !approved ? [`Review note: ${reason}`] : []),
      approved
        ? `You can view your verification status anytime in your Client Portal account.`
        : `Please upload an updated document image or details in your Client Portal.`,
    ],
    actionLabel: 'Open Documents & Verification',
    actionUrl: `${env.portals.clientUrl}/account`,
    relatedEntityType: 'verification',
    relatedEntityID: ctx.verificationID,
  });
}

export async function listEmailLogs(query: {
  page: number;
  pageSize: number;
  eventType?: string;
  deliveryStatus?: string;
  q?: string;
}) {
  await ensureAuthNotificationSchema();
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (query.eventType) {
    where.push('eventType = ?');
    params.push(query.eventType);
  }
  if (query.deliveryStatus) {
    where.push('deliveryStatus = ?');
    params.push(query.deliveryStatus);
  }
  if (query.q) {
    where.push('(recipientEmail LIKE ? OR subject LIKE ? OR eventType LIKE ?)');
    const like = `%${query.q}%`;
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.pageSize;

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT emailLogID, recipientEmail, recipientType, recipientID, eventType,
            subject, LEFT(bodyText, 400) AS previewText, deliveryStatus,
            providerMessageId, errorMessage, relatedEntityType, relatedEntityID, createdAt
     FROM emaillog
     ${whereSql}
     ORDER BY emailLogID DESC
     LIMIT ? OFFSET ?`,
    [...params, query.pageSize, offset],
  );

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM emaillog ${whereSql}`,
    params,
  );

  return {
    data: rows,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: Number(countRows[0]?.total ?? 0),
    },
  };
}
