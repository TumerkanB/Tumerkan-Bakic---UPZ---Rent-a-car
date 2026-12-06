import { apiRequest } from '../../lib/apiClient';

export interface SettingRow {
  settingKey: string;
  settingValue: string;
  description: string | null;
}

export interface TaxRuleRow {
  appliesTo: string;
  taxName: string;
  ratePercent: string;
}

export interface CurrencyRow {
  currencyCode: string;
  currencyName: string;
  exchangeRateToBase: string;
  isBase: number;
  isActive: number;
}

export interface StaffUserRow {
  userID: number;
  username: string;
  email: string;
  roleID: number;
  roleName: string;
  branchID: number | null;
  branchName: string | null;
  isActive: number;
  failedLoginCount: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface RoleRow {
  roleID: number;
  roleName: string;
}

export interface PermissionRow {
  permissionID: number;
  permissionName: string;
}

export interface CarPriceAuditRow {
  auditID: number;
  carID: number;
  licensePlate: string | null;
  brandName: string | null;
  modelName: string | null;
  oldDailyRate: string | null;
  newDailyRate: string | null;
  actionType: 'INSERT' | 'UPDATE' | 'DELETE';
  changedAt: string;
  changedBy: string;
  changedByUsername: string | null;
}

export interface CategoryPriceAuditRow {
  auditID: number;
  categoryID: number;
  categoryName: string | null;
  oldDailyRate: string | null;
  newDailyRate: string | null;
  actionType: 'INSERT' | 'UPDATE' | 'DELETE';
  changedAt: string;
  changedBy: string;
  changedByUsername: string | null;
}

export interface EmailLogRow {
  emailLogID: number;
  recipientEmail: string;
  recipientType: 'client' | 'staff';
  recipientID: number | null;
  eventType: string;
  subject: string;
  previewText: string;
  deliveryStatus: 'sent' | 'logged' | 'skipped_opt_out' | 'failed';
  providerMessageId: string | null;
  errorMessage: string | null;
  relatedEntityType: string | null;
  relatedEntityID: number | null;
  createdAt: string;
}

export const adminApi = {
  listSettings: () => apiRequest<{ data: SettingRow[] }>('/admin/settings'),
  updateSetting: (key: string, body: { settingValue: number; description?: string | null }) =>
    apiRequest<{ ok: boolean }>(`/admin/settings/${encodeURIComponent(key)}`, { method: 'PUT', body }),

  listTaxRules: () => apiRequest<{ data: TaxRuleRow[] }>('/admin/tax-rules'),
  updateTaxRule: (appliesTo: string, body: { taxName: string; ratePercent: number }) =>
    apiRequest<{ ok: boolean }>(`/admin/tax-rules/${encodeURIComponent(appliesTo)}`, { method: 'PUT', body }),

  listCurrencies: () => apiRequest<{ data: CurrencyRow[] }>('/admin/currencies'),
  createCurrency: (body: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>('/admin/currencies', { method: 'POST', body }),
  updateCurrency: (code: string, body: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>(`/admin/currencies/${encodeURIComponent(code)}`, { method: 'PUT', body }),
  toggleCurrency: (code: string) =>
    apiRequest<{ ok: boolean }>(`/admin/currencies/${encodeURIComponent(code)}/toggle`, { method: 'PATCH' }),
  deleteCurrency: (code: string) =>
    apiRequest<{ ok: boolean }>(`/admin/currencies/${encodeURIComponent(code)}`, { method: 'DELETE' }),

  listUsers: (params: { page: number; pageSize: number; q?: string; roleID?: string; isActive?: string }) => {
    const sp = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.q) sp.set('q', params.q);
    if (params.roleID) sp.set('roleID', params.roleID);
    if (params.isActive !== undefined && params.isActive !== '') sp.set('isActive', params.isActive);
    return apiRequest<{
      data: StaffUserRow[];
      pagination: { page: number; pageSize: number; total: number };
    }>(`/admin/users?${sp.toString()}`);
  },
  createUser: (body: Record<string, unknown>) =>
    apiRequest<{ userID: number }>('/admin/users', { method: 'POST', body }),
  updateUser: (id: number, body: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>(`/admin/users/${id}`, { method: 'PUT', body }),
  resetUserPassword: (id: number, password: string) =>
    apiRequest<{ ok: boolean }>(`/admin/users/${id}/reset-password`, { method: 'POST', body: { password } }),
  unlockUser: (id: number) => apiRequest<{ ok: boolean }>(`/admin/users/${id}/unlock`, { method: 'POST' }),

  getRolesAndPermissions: () =>
    apiRequest<{
      roles: RoleRow[];
      permissions: PermissionRow[];
      mappings: { roleID: number; permissionID: number }[];
    }>('/admin/roles'),
  updateRolePermissions: (roleID: number, permissionIDs: number[]) =>
    apiRequest<{ ok: boolean }>(`/admin/roles/${roleID}/permissions`, {
      method: 'PUT',
      body: { permissionIDs },
    }),

  listCarPriceAudit: (params: { page: number; pageSize: number; q?: string }) => {
    const sp = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.q) sp.set('q', params.q);
    return apiRequest<{
      data: CarPriceAuditRow[];
      pagination: { page: number; pageSize: number; total: number };
    }>(`/audit-logs/car-prices?${sp.toString()}`);
  },
  listCategoryPriceAudit: (params: { page: number; pageSize: number; q?: string }) => {
    const sp = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.q) sp.set('q', params.q);
    return apiRequest<{
      data: CategoryPriceAuditRow[];
      pagination: { page: number; pageSize: number; total: number };
    }>(`/audit-logs/category-prices?${sp.toString()}`);
  },
  listEmailLogs: (params: {
    page: number;
    pageSize: number;
    deliveryStatus?: string;
    q?: string;
  }) => {
    const sp = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.deliveryStatus) sp.set('deliveryStatus', params.deliveryStatus);
    if (params.q) sp.set('q', params.q);
    return apiRequest<{
      data: EmailLogRow[];
      pagination: { page: number; pageSize: number; total: number };
    }>(`/admin/email-logs?${sp.toString()}`);
  },
};
