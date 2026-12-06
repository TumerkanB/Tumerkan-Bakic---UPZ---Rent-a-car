import { apiRequest, apiUpload } from '../../lib/apiClient';
import type { ClientAuthResponse } from '../auth/clientAuthApi';

export interface AccountProfile {
  clientID: number;
  name: string;
  surname: string;
  email: string;
  phone: string | null;
  username: string;
  dateOfBirth: string | null;
  bookingEmails?: boolean;
  lastLoginAt: string | null;
  createdAt: string;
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

export interface AccountSummary {
  totalRentals: number;
  lifetimeSpend: number;
  loyaltyDiscountPercent: number;
}

export interface AccountReservation {
  reservationID: number;
  startDate: string;
  endDate: string;
  returnedAt: string | null;
  status: 'Pending' | 'Active' | 'Completed' | 'Cancelled';
  confirmedAt: string | null;
  confirmedBy: string | null;
  cancellationReason?: string | null;
  requestedStartDate: string | null;
  requestedEndDate: string | null;
  dateChangeStatus: 'Pending' | 'Approved' | 'Rejected' | null;
  dateChangeReason: string | null;
  dateChangeRequestedAt: string | null;
  dateChangeNote: string | null;
  totalPrice: number | null;
  discountAmount: number;
  depositAmount: number | null;
  carID: number;
  plate: string;
  fuelType: string;
  transmission: string;
  brandName: string;
  modelName: string;
  categoryName: string;
  pickupBranch: string;
  dropoffPlace: string;
  thumbnail: string | null;
  totalDue: number | null;
  paid: number | null;
  balance: number | null;
  paymentStatus: string | null;
  depositHeld: number | null;
}

export interface AccountVerification {
  verificationID: number;
  documentType: 'DrivingLicence' | 'Passport' | 'NationalID' | 'Other';
  documentID: string;
  attribute: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  fileReference: string | null;
  isVerified: number;
  verifiedAt: string | null;
  documentCountry: string | null;
}

export interface AccountCurrency {
  currencyCode: string;
  currencyName: string;
  exchangeRateToBase: number;
  isBase: number;
}

export interface AccountPayment {
  paymentID: number;
  receiptNumber: string;
  reservationID: number;
  paymentType: string;
  amount: number;
  currencyCode: string;
  amountBase: number;
  method: string;
  reference?: string | null;
  paidAt: string;
}

export interface AccountInvoice {
  invoiceID: number;
  invoiceNumber: string;
  invoiceType: 'Invoice' | 'CreditNote';
  reservationID: number;
  creditsInvoiceID: number | null;
  status: 'Issued' | 'Voided';
  isFinal: number;
  issuedAt: string;
  currencyCode: string;
  customerName: string;
  customerEmail: string | null;
  customerAddress: string | null;
  subtotal: number;
  discount: number;
  taxTotal: number;
  total: number;
  voidReason: string | null;
  issuedBy: string | null;
  carPlate?: string;
  brandName?: string;
  modelName?: string;
  startDate?: string;
  endDate?: string;
}

export interface AccountInvoiceLine {
  lineID: number;
  invoiceID: number;
  lineNo: number;
  description: string;
  quantity: number;
  unitAmount: number;
  amount: number;
  taxRatePercent: number;
  taxAmount: number;
}

export interface AccountInvoiceDetailResponse {
  invoice: AccountInvoice;
  lines: AccountInvoiceLine[];
}

export interface AccountOverviewResponse {
  profile: AccountProfile;
  summary: AccountSummary;
  reservations: AccountReservation[];
  verifications: AccountVerification[];
  payments: AccountPayment[];
  currencies: AccountCurrency[];
  invoices: AccountInvoice[];
}

export function fetchAccountOverview(): Promise<AccountOverviewResponse> {
  return apiRequest<AccountOverviewResponse>('/client/account');
}

export function fetchClientInvoiceDetail(invoiceID: number): Promise<AccountInvoiceDetailResponse> {
  return apiRequest<AccountInvoiceDetailResponse>(`/client/account/invoices/${invoiceID}`);
}

export function updateClientProfile(payload: {
  email: string;
  phone: string;
  address: {
    street: string;
    number: string;
    apt?: string;
    zip: string;
    cityID: number;
  };
}): Promise<ClientAuthResponse> {
  return apiRequest<ClientAuthResponse>('/client/account/profile', {
    method: 'PATCH',
    body: payload,
  });
}

export function updateClientUsername(username: string, currentPassword: string): Promise<ClientAuthResponse> {
  return apiRequest<ClientAuthResponse>('/client/account/username', {
    method: 'PATCH',
    body: { username, currentPassword },
  });
}

export function changeClientPassword(currentPassword: string, newPassword: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/client/account/password', {
    method: 'PATCH',
    body: { currentPassword, newPassword },
  });
}

export function updateClientPreferences(bookingEmails: boolean): Promise<{ bookingEmails: boolean }> {
  return apiRequest<{ bookingEmails: boolean }>('/client/account/preferences', {
    method: 'PATCH',
    body: { bookingEmails },
  });
}

export function uploadClientDocumentPhoto(
  file: File,
): Promise<{ url: string; path: string; key: string; storage: 'local' | 'r2' }> {
  return apiUpload('/client/account/upload-document', file);
}

export function submitClientVerification(payload: {
  documentType: 'DrivingLicence' | 'Passport' | 'NationalID' | 'Other';
  documentID: string;
  documentCountryID: number;
  attribute?: string;
  issueDate?: string;
  expiryDate?: string;
  fileReference?: string;
}): Promise<{ verificationID: number }> {
  return apiRequest<{ verificationID: number }>('/client/account/verifications', {
    method: 'POST',
    body: payload,
  });
}

export function deleteClientVerification(verificationID: number): Promise<void> {
  return apiRequest<void>(`/client/account/verifications/${verificationID}`, {
    method: 'DELETE',
  });
}

export function payClientReservation(
  reservationID: number,
  payload: {
    paymentType: 'Deposit' | 'Payment';
    amount: number;
    currencyCode?: string;
    method: 'Card' | 'BankTransfer';
    cardholderName?: string;
    cardLast4?: string;
    bankReference?: string;
  },
): Promise<{
  payment: AccountPayment;
  balanceSummary: {
    totalDue: number;
    paid: number;
    balance: number;
    depositRequired: number;
    depositHeld: number;
    paymentStatus: string;
  } | null;
}> {
  return apiRequest(`/client/account/reservations/${reservationID}/pay`, {
    method: 'POST',
    body: payload,
  });
}

export function cancelClientReservation(
  reservationID: number,
  reason: string,
): Promise<{ ok: boolean; reservationID: number }> {
  return apiRequest<{ ok: boolean; reservationID: number }>(`/client/account/reservations/${reservationID}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}

export function requestClientDateChange(
  reservationID: number,
  payload: { startDate: string; endDate: string; reason?: string },
): Promise<{
  ok: boolean;
  reservationID: number;
  requestedStartDate: string;
  requestedEndDate: string;
  estimatedPrice: number;
}> {
  return apiRequest(`/client/account/reservations/${reservationID}/date-change`, {
    method: 'POST',
    body: payload,
  });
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
  severity: 'info' | 'warning' | 'danger' | 'success';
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

export function fetchClientNotifications(): Promise<ClientNotificationsResponse> {
  return apiRequest<ClientNotificationsResponse>('/client/account/notifications');
}

export function markClientNotificationsRead(): Promise<{ ok: true; readAt: string }> {
  return apiRequest<{ ok: true; readAt: string }>('/client/account/notifications/read', {
    method: 'POST',
  });
}
