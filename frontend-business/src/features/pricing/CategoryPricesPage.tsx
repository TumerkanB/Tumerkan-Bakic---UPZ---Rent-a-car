import { Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { fetchCategories, type CategoryItem } from '../fleet/fleetApi';
import { pricingApi, type CategoryPriceRow } from './pricingApi';

export function CategoryPricesPage() {
  const { showSuccess, showError } = useToast();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [prices, setPrices] = useState<CategoryPriceRow[]>([]);
  const [filterCat, setFilterCat] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<CategoryPriceRow | null>(null);

  const [mode, setMode] = useState<'base' | 'season'>('base');
  const [categoryID, setCategoryID] = useState('');
  const [dailyRate, setDailyRate] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [effectiveTo, setEffectiveTo] = useState('');
  const [seasonName, setSeasonName] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, priceRes] = await Promise.all([
        fetchCategories(),
        pricingApi.listCategoryPrices(filterCat ? Number(filterCat) : undefined),
      ]);
      setCategories(catRes.items);
      setPrices(priceRes.data);
      if (!categoryID && catRes.items[0]) {
        setCategoryID(String(catRes.items[0].categoryID));
      }
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load category prices');
    } finally {
      setLoading(false);
    }
  }, [filterCat, categoryID, showError]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryID || !dailyRate || !effectiveFrom) return;
    setSaving(true);
    try {
      if (mode === 'base') {
        await pricingApi.setCategoryBasePrice({
          categoryID: Number(categoryID),
          dailyRate: Number(dailyRate),
          effectiveFrom,
        });
        showSuccess('Base category price set');
      } else {
        await pricingApi.setCategorySeasonPrice({
          categoryID: Number(categoryID),
          dailyRate: Number(dailyRate),
          effectiveFrom,
          effectiveTo,
          seasonName,
        });
        showSuccess('Seasonal category price added');
      }
      setDailyRate('');
      setSeasonName('');
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to save price');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await pricingApi.deleteCategoryPrice(deleteTarget.priceID);
      showSuccess('Price entry deleted');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to delete price entry');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Category Pricing</h1>
        <p className="mt-1 text-sm text-slate-500">
          Set base daily rates and seasonal price overrides per vehicle category via database procedures.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('base')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              mode === 'base'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Set Base Price
          </button>
          <button
            type="button"
            onClick={() => setMode('season')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              mode === 'season'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Add Seasonal Price
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Category *</label>
            <select
              value={categoryID}
              onChange={(e) => setCategoryID(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {categories.map((c) => (
                <option key={c.categoryID} value={c.categoryID}>
                  {c.categoryName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Daily Rate (EUR) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={dailyRate}
              onChange={(e) => setDailyRate(e.target.value)}
              required
              placeholder="45.00"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Effective From *</label>
            <input
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {mode === 'season' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Effective To *</label>
                <input
                  type="date"
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Season Name *</label>
                <input
                  type="text"
                  value={seasonName}
                  onChange={(e) => setSeasonName(e.target.value)}
                  required
                  placeholder="Summer Peak"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {saving ? 'Saving...' : mode === 'base' ? 'Apply Base Price' : 'Add Seasonal Price'}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Configured Category Rates</h2>
          <div className="flex items-center gap-2">
            <select
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.categoryID} value={c.categoryID}>
                  {c.categoryName}
                </option>
              ))}
            </select>
            <ExportMenu
              filename="category-prices.csv"
              title="Category Daily & Seasonal Pricing"
              rows={prices}
              columns={[
                { header: 'Category', value: (p) => p.categoryName },
                { header: 'Type', value: (p) => (p.isSeasonal ? 'Seasonal' : 'Base') },
                { header: 'Season', value: (p) => p.seasonName ?? '' },
                { header: 'Daily Rate (EUR)', value: (p) => p.dailyRate },
                { header: 'Effective From', value: (p) => p.effectiveFrom },
                { header: 'Effective To', value: (p) => p.effectiveTo ?? '' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading prices...</div>
        ) : prices.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No category prices configured yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Season</th>
                  <th className="px-4 py-3">Daily Rate</th>
                  <th className="px-4 py-3">From</th>
                  <th className="px-4 py-3">To</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prices.map((p) => (
                  <tr key={p.priceID} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{p.categoryName}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          p.isSeasonal ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {p.isSeasonal ? 'Seasonal' : 'Base'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.seasonName ?? '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{p.dailyRate} EUR</td>
                    <td className="px-4 py-3 text-slate-600">{p.effectiveFrom}</td>
                    <td className="px-4 py-3 text-slate-600">{p.effectiveTo ?? 'Open-ended'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete category price?"
        message={`Remove ${deleteTarget?.categoryName} (${deleteTarget?.dailyRate} EUR) price entry?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
