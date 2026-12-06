import { Router } from 'express';
import multer from 'multer';
import { BadRequestError } from '../../errors/AppError.js';
import { authenticateClient } from '../../middleware/auth.js';
import { createUploadLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import {
  getClientNotifications,
  markClientNotificationsRead,
} from '../notifications/notifications.service.js';
import { saveMediaFile } from '../uploads/storage.service.js';
import {
  cancelClientReservationSchema,
  changePasswordSchema,
  clientBookingQuoteSchema,
  createClientReservationSchema,
  payClientReservationSchema,
  requestDateChangeSchema,
  submitClientVerificationSchema,
  updateClientPreferencesSchema,
  updateProfileSchema,
  updateUsernameSchema,
  type CancelClientReservationInput,
  type ChangePasswordInput,
  type ClientBookingQuoteInput,
  type CreateClientReservationInput,
  type PayClientReservationInput,
  type RequestDateChangeInput,
  type SubmitClientVerificationInput,
  type UpdateClientPreferencesInput,
  type UpdateProfileInput,
  type UpdateUsernameInput,
} from './clientAccount.schema.js';
import {
  cancelClientReservation,
  changeClientPassword,
  createClientReservation,
  deleteClientPendingVerification,
  getClientAccountOverview,
  getClientBookingQuote,
  getClientInvoiceDetail,
  payClientReservation,
  requestClientDateChange,
  submitClientVerification,
  updateClientContact,
  updateClientPreferences,
  updateClientUsername,
} from './clientAccount.service.js';

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const DOC_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export const clientAccountRouter = Router();

const clientUploadLimiter = createUploadLimiter();

clientAccountRouter.use(authenticateClient);

clientAccountRouter.get('/', async (req, res) => {
  const data = await getClientAccountOverview(req.client!.clientID);
  res.json(data);
});

clientAccountRouter.get('/notifications', async (req, res) => {
  const result = await getClientNotifications(req.client!.clientID);
  res.json(result);
});

clientAccountRouter.post('/notifications/read', async (req, res) => {
  const result = await markClientNotificationsRead(req.client!.clientID);
  res.json(result);
});

clientAccountRouter.patch('/profile', validate({ body: updateProfileSchema }), async (req, res) => {
  const input = req.body as UpdateProfileInput;
  const result = await updateClientContact(req.client!.clientID, input);
  res.json(result);
});

clientAccountRouter.patch('/username', validate({ body: updateUsernameSchema }), async (req, res) => {
  const { username, currentPassword } = req.body as UpdateUsernameInput;
  const result = await updateClientUsername(req.client!.clientID, username, currentPassword);
  res.json(result);
});

clientAccountRouter.patch('/password', validate({ body: changePasswordSchema }), async (req, res) => {
  const { currentPassword, newPassword } = req.body as ChangePasswordInput;
  await changeClientPassword(req.client!.clientID, currentPassword, newPassword);
  res.json({ message: 'Password updated successfully' });
});

clientAccountRouter.patch(
  '/preferences',
  validate({ body: updateClientPreferencesSchema }),
  async (req, res) => {
    const { bookingEmails } = req.body as UpdateClientPreferencesInput;
    const result = await updateClientPreferences(req.client!.clientID, bookingEmails);
    res.json(result);
  },
);

clientAccountRouter.post(
  '/reservations/quote',
  validate({ body: clientBookingQuoteSchema }),
  async (req, res) => {
    const input = req.body as ClientBookingQuoteInput;
    const quote = await getClientBookingQuote(req.client!.clientID, input);
    res.json(quote);
  },
);

clientAccountRouter.post(
  '/reservations',
  validate({ body: createClientReservationSchema }),
  async (req, res) => {
    const input = req.body as CreateClientReservationInput;
    const result = await createClientReservation(req.client!.clientID, input);
    res.status(201).json(result);
  },
);

clientAccountRouter.post(
  '/reservations/:id/cancel',
  validate({ body: cancelClientReservationSchema }),
  async (req, res) => {
    const reservationID = Number(req.params.id);
    if (!Number.isInteger(reservationID) || reservationID <= 0) {
      throw new BadRequestError('Invalid reservation ID');
    }
    const { reason } = req.body as CancelClientReservationInput;
    const result = await cancelClientReservation(req.client!.clientID, reservationID, reason);
    res.json(result);
  },
);

clientAccountRouter.post(
  '/reservations/:id/date-change',
  validate({ body: requestDateChangeSchema }),
  async (req, res) => {
    const reservationID = Number(req.params.id);
    if (!Number.isInteger(reservationID) || reservationID <= 0) {
      throw new BadRequestError('Invalid reservation ID');
    }
    const input = req.body as RequestDateChangeInput;
    const result = await requestClientDateChange(req.client!.clientID, reservationID, input);
    res.json(result);
  },
);

clientAccountRouter.post(
  '/reservations/:id/pay',
  validate({ body: payClientReservationSchema }),
  async (req, res) => {
    const reservationID = Number(req.params.id);
    if (!Number.isInteger(reservationID) || reservationID <= 0) {
      throw new BadRequestError('Invalid reservation ID');
    }
    const input = req.body as PayClientReservationInput;
    const result = await payClientReservation(req.client!.clientID, reservationID, input);
    res.status(201).json(result);
  },
);

clientAccountRouter.post('/upload-document', clientUploadLimiter, docUpload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) {
    throw new BadRequestError('No file uploaded');
  }
  const ext = DOC_MIME_EXT[file.mimetype];
  if (!ext) {
    throw new BadRequestError('Only jpg, png, and webp images are allowed (max 5 MB)');
  }
  const saved = await saveMediaFile({
    folder: 'users',
    ext,
    contentType: file.mimetype,
    buffer: file.buffer,
  });
  res.status(201).json(saved);
});

clientAccountRouter.post(
  '/verifications',
  validate({ body: submitClientVerificationSchema }),
  async (req, res) => {
    const input = req.body as SubmitClientVerificationInput;
    const created = await submitClientVerification(req.client!.clientID, input);
    res.status(201).json(created);
  },
);

clientAccountRouter.get('/invoices/:id', async (req, res) => {
  const invoiceID = Number(req.params.id);
  if (!Number.isInteger(invoiceID) || invoiceID <= 0) {
    throw new BadRequestError('Invalid invoice ID');
  }
  const detail = await getClientInvoiceDetail(req.client!.clientID, invoiceID);
  res.json(detail);
});

clientAccountRouter.delete('/verifications/:id', async (req, res) => {
  const verificationID = Number(req.params.id);
  if (!Number.isInteger(verificationID) || verificationID <= 0) {
    throw new BadRequestError('Invalid verification ID');
  }
  await deleteClientPendingVerification(req.client!.clientID, verificationID);
  res.status(204).end();
});
