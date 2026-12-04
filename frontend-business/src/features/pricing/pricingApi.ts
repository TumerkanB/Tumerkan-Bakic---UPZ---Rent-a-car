import { apiRequest } from '../../lib/apiClient';

export interface CategoryPriceRow {
  priceID: number;
  categoryID: number;
  categoryName: string;
  dailyRate: string;
  isSeasonal: number;
  seasonName: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface PromoCodeRow {
  promoCodeID: number;
  code: string;
  description: string | null;
  discountType: 'Percent' | 'Fixed';
  discountValue: string;
  validFrom: string;
  validTo: string;
  minDays: number;
  maxUses: number | null;
  categoryID: number | null;
  categoryName: string | null;
  isActive: number;
  timesUsed: number;
}

export interface LoyaltyTierRow {
  tierID: number;
  tierName: string;
  minCompletedRentals: number;
  discountPercent: string;
  isActive: number;
}

export interface RentalExtraRow {
  extraID: number;
  extraName: string;
  pricingType: 'PerDay' | 'Flat';
  unitPrice: string;
  isActive: number;
}

export const pricingApi = {
  listCategoryPrices: (categoryID?: number) =>
    apiRequest<{ data: CategoryPriceRow[] }>(
      `/pricing/category-prices${categoryID ? `?categoryID=${categoryID}` : ''}`,
    ),
  setCategoryBasePrice: (body: { categoryID: number; dailyRate: number; effectiveFrom: string }) =>
    apiRequest<{ ok: boolean }>('/pricing/category-prices/base', { method: 'POST', body }),
  setCategorySeasonPrice: (body: {
    categoryID: number;
    dailyRate: number;
    effectiveFrom: string;
    effectiveTo: string;
    seasonName: string;
  }) => apiRequest<{ ok: boolean }>('/pricing/category-prices/season', { method: 'POST', body }),
  deleteCategoryPrice: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/category-prices/${id}`, { method: 'DELETE' }),

  listPromos: (params: { page: number; pageSize: number; q?: string; isActive?: string }) => {
    const sp = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.q) sp.set('q', params.q);
    if (params.isActive !== undefined && params.isActive !== '') sp.set('isActive', params.isActive);
    return apiRequest<{
      data: PromoCodeRow[];
      pagination: { page: number; pageSize: number; total: number };
    }>(`/pricing/promos?${sp.toString()}`);
  },
  createPromo: (body: Record<string, unknown>) =>
    apiRequest<{ promoCodeID: number }>('/pricing/promos', { method: 'POST', body }),
  updatePromo: (id: number, body: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>(`/pricing/promos/${id}`, { method: 'PUT', body }),
  togglePromo: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/promos/${id}/toggle`, { method: 'PATCH' }),
  deletePromo: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/promos/${id}`, { method: 'DELETE' }),

  listLoyaltyTiers: () => apiRequest<{ data: LoyaltyTierRow[] }>('/pricing/loyalty-tiers'),
  createLoyaltyTier: (body: Record<string, unknown>) =>
    apiRequest<{ tierID: number }>('/pricing/loyalty-tiers', { method: 'POST', body }),
  updateLoyaltyTier: (id: number, body: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>(`/pricing/loyalty-tiers/${id}`, { method: 'PUT', body }),
  toggleLoyaltyTier: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/loyalty-tiers/${id}/toggle`, { method: 'PATCH' }),
  deleteLoyaltyTier: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/loyalty-tiers/${id}`, { method: 'DELETE' }),

  listExtras: () => apiRequest<{ data: RentalExtraRow[] }>('/pricing/extras'),
  createExtra: (body: Record<string, unknown>) =>
    apiRequest<{ extraID: number }>('/pricing/extras', { method: 'POST', body }),
  updateExtra: (id: number, body: Record<string, unknown>) =>
    apiRequest<{ ok: boolean }>(`/pricing/extras/${id}`, { method: 'PUT', body }),
  toggleExtra: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/extras/${id}/toggle`, { method: 'PATCH' }),
  deleteExtra: (id: number) =>
    apiRequest<{ ok: boolean }>(`/pricing/extras/${id}`, { method: 'DELETE' }),
};
