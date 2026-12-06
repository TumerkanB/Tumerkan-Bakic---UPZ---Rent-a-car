import { z } from 'zod';

export const updateUsernameSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(100)
    .refine((val) => !/\s/.test(val), 'Username cannot contain spaces'),
  currentPassword: z.string().min(1, 'Current password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const updateClientPreferencesSchema = z.object({
  bookingEmails: z.boolean(),
});

export const updateProfileSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Valid email is required')
    .max(255)
    .refine((val) => !/\s/.test(val), 'Email cannot contain spaces'),
  phone: z.string().trim().min(6, 'Phone number must be at least 6 characters').max(50),
  address: z.object({
    street: z.string().trim().min(1, 'Street is required').max(255),
    number: z.string().trim().min(1, 'House/building number is required').max(20),
    apt: z.string().trim().max(20).optional(),
    zip: z.string().trim().min(1, 'ZIP/postal code is required').max(20),
    cityID: z.coerce.number().int().positive('City is required'),
  }),
});

export const bookingExtraItemSchema = z.object({
  extraID: z.coerce.number().int().positive('Invalid rental extra ID'),
  quantity: z.coerce
    .number()
    .int()
    .positive('Extra quantity must be at least 1')
    .max(20, 'Maximum quantity per extra is 20')
    .default(1),
});

export const clientBookingQuoteSchema = z.object({
  carID: z.coerce.number().int().positive('Vehicle is required'),
  startDate: z.string().trim().min(1, 'Pick-up date is required'),
  endDate: z.string().trim().min(1, 'Return date is required'),
  dropoffLocationID: z.coerce.number().int().positive().optional(),
  promoCode: z
    .string()
    .trim()
    .max(30, 'Promo code must be at most 30 characters')
    .transform((v) => (v.length > 0 ? v.toUpperCase() : undefined))
    .optional(),
  extras: z.array(bookingExtraItemSchema).max(20).optional(),
});

export const createClientReservationSchema = clientBookingQuoteSchema;

export const cancelClientReservationSchema = z.object({
  reason: z.string().trim().min(1, 'Please provide a cancellation reason').max(255),
});

export const requestDateChangeSchema = z.object({
  startDate: z.string().trim().min(1, 'Pick-up date is required'),
  endDate: z.string().trim().min(1, 'Return date is required'),
  reason: z.string().trim().max(255).optional(),
});

export const payClientReservationSchema = z.object({
  paymentType: z.enum(['Deposit', 'Payment']),
  amount: z.coerce
    .number()
    .finite('Amount must be valid')
    .positive('Payment amount must be greater than zero')
    .max(100000, 'Amount exceeds online payment limit'),
  currencyCode: z
    .string()
    .trim()
    .length(3, 'Currency code must be 3 letters')
    .transform((v) => v.toUpperCase())
    .optional(),
  method: z.enum(['Card', 'BankTransfer']).default('Card'),
  cardholderName: z.string().trim().min(2, 'Cardholder name is required').max(80).optional(),
  cardLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Card last 4 digits must be 4 numbers')
    .optional(),
  bankReference: z.string().trim().max(40).optional(),
});

export const submitClientVerificationSchema = z
  .object({
    documentType: z.enum(['DrivingLicence', 'Passport', 'NationalID', 'Other']),
    documentID: z.string().trim().min(1, 'Document number is required').max(100),
    documentCountryID: z.coerce.number().int().positive('Issuing country is required'),
    attribute: z.string().trim().max(100).nullable().optional(),
    issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').nullable().optional(),
    expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').nullable().optional(),
    fileReference: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.documentType === 'DrivingLicence') {
      if (!val.issueDate) {
        ctx.addIssue({ code: 'custom', path: ['issueDate'], message: 'Issue date is required for a driving licence' });
      }
      if (!val.expiryDate) {
        ctx.addIssue({ code: 'custom', path: ['expiryDate'], message: 'Expiry date is required for a driving licence' });
      }
    }
  });

export type UpdateUsernameInput = z.infer<typeof updateUsernameSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateClientPreferencesInput = z.infer<typeof updateClientPreferencesSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type BookingExtraItemInput = z.infer<typeof bookingExtraItemSchema>;
export type ClientBookingQuoteInput = z.infer<typeof clientBookingQuoteSchema>;
export type CreateClientReservationInput = z.infer<typeof createClientReservationSchema>;
export type CancelClientReservationInput = z.infer<typeof cancelClientReservationSchema>;
export type RequestDateChangeInput = z.infer<typeof requestDateChangeSchema>;
export type PayClientReservationInput = z.infer<typeof payClientReservationSchema>;
export type SubmitClientVerificationInput = z.infer<typeof submitClientVerificationSchema>;
