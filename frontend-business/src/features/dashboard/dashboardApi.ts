import { apiRequest } from '../../lib/apiClient';

export interface TodayReservationRow {
  reservationID: number;
  startDate?: string;
  endDate?: string;
  status: string;
  confirmedAt?: string | null;
  plate: string;
  brandName: string;
  modelName: string;
  clientName: string;
  clientPhone: string | null;
  branchName: string;
}

export interface OverdueRow {
  reservationID: number;
  clientName: string;
  clientSurname: string;
  clientPhone: string | null;
  carPlate: string;
  endDate: string;
  hoursOverdue: number;
}

export interface PendingRefundRow {
  reservationID: number;
  status: string;
  clientName: string;
  overpaymentToRefund: string;
  depositHeld: string;
}

export interface ComplianceRow {
  carID: number;
  plate: string;
  branchName: string;
  status: string;
  currentMileage: number;
  issues: string;
}

export interface OpenBalanceRow {
  reservationID: number;
  status: string;
  totalDue: string;
  paid: string;
  balance: string;
  paymentStatus: string;
  clientName: string;
}

export interface AvailableCarRow {
  carID: number;
  plate: string;
  brandName: string;
  modelName: string;
  categoryName: string;
  fuelType: string;
  transmission: string;
  dailyRate: string | null;
  branchName: string;
  thumbnail: string | null;
}

export interface BrandRevenueRow {
  brandName: string;
  totalReservations: number;
  totalRevenue: string;
  extraCharges: string;
  grossRental?: string;
  discounts?: string;
}

export interface DateChangeRequestRow {
  reservationID: number;
  startDate: string;
  endDate: string;
  requestedStartDate: string;
  requestedEndDate: string;
  dateChangeReason: string | null;
  status: string;
  plate: string;
  brandName: string;
  modelName: string;
  clientName: string;
  branchName: string;
}

export interface DashboardOverviewResponse {
  todaysPickups: TodayReservationRow[];
  todaysReturns: TodayReservationRow[];
  overdueRentals: OverdueRow[];
  pendingRefunds: PendingRefundRow[];
  complianceAlerts: ComplianceRow[];
  openBalances: OpenBalanceRow[];
  availableCars: AvailableCarRow[];
  topBrands: BrandRevenueRow[];
  pendingConfirmations?: TodayReservationRow[];
  dateChangeRequests?: DateChangeRequestRow[];
}

export interface GlobalSearchResponse {
  reservations: {
    reservationID: number;
    status: string;
    startDate: string;
    plate: string;
    clientName: string;
  }[];
  cars: {
    carID: number;
    plate: string;
    status: string;
    brandName: string;
    modelName: string;
    branchName: string;
  }[];
  clients: {
    clientID: number;
    name: string;
    surname: string;
    email: string;
    phone: string | null;
  }[];
}

export interface StaffNotificationItem {
  id: string;
  category: 'unconfirmed_booking' | 'date_change_request' | 'pending_verification' | 'overdue_rental';
  severity: 'info' | 'warning' | 'danger' | 'success';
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

export const dashboardApi = {
  getOverview: () => apiRequest<DashboardOverviewResponse>('/dashboard/overview'),
  getNotifications: () => apiRequest<StaffNotificationsResponse>('/dashboard/notifications'),
  getRevenueReport: (from: string, to: string) =>
    apiRequest<{ data: BrandRevenueRow[] }>(`/dashboard/revenue?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  globalSearch: (q: string) =>
    apiRequest<GlobalSearchResponse>(`/dashboard/search?q=${encodeURIComponent(q)}`),
};
