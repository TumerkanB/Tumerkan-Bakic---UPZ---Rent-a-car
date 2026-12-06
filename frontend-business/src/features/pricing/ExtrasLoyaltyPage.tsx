import { Edit2, Plus, Power, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { pricingApi, type LoyaltyTierRow, type RentalExtraRow } from './pricingApi';

export function ExtrasLoyaltyPage() {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState<'extras' | 'loyalty'>('extras');
  const [extras, setExtras] = useState<RentalExtraRow[]>([]);
  const [tiers, setTiers] = useState<LoyaltyTierRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingExtra, setEditingExtra] = useState<RentalExtraRow | null>(null);
  const [extraName, setExtraName] = useState('');
  const [pricingType, setPricingType] = useState<'PerDay' | 'Flat'>('PerDay');
  const [unitPrice, setUnitPrice] = useState('');
  const [deleteExtra, setDeleteExtra] = useState<RentalExtraRow | null>(null);

  const [editingTier, setEditingTier] = useState<LoyaltyTierRow | null>(null);
  const [tierName, setTierName] = useState('');
  const [minRentals, setMinRentals] = useState('');
  const [discountPercent, setDiscountPercent] = useState('');
  const [deleteTier, setDeleteTier] = useState<LoyaltyTierRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, tierRes] = await Promise.all([pricingApi.listExtras(), pricingApi.listLoyaltyTiers()]);
      setExtras(exRes.data);
      setTiers(tierRes.data);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load extras & loyalty');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveExtra(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        extraName,
        pricingType,
        unitPrice: Number(unitPrice),
        isActive: editingExtra ? Boolean(editingExtra.isActive) : true,
      };
      if (editingExtra) {
        await pricingApi.updateExtra(editingExtra.extraID, payload);
        showSuccess('Rental extra updated');
      } else {
        await pricingApi.createExtra(payload);
        showSuccess('Rental extra created');
      }
      setEditingExtra(null);
      setExtraName('');
      setUnitPrice('');
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to save extra');
    }
  }

  async function saveTier(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        tierName,
        minCompletedRentals: Number(minRentals),
        discountPercent: Number(discountPercent),
        isActive: editingTier ? Boolean(editingTier.isActive) : true,
      };
      if (editingTier) {
        await pricingApi.updateLoyaltyTier(editingTier.tierID, payload);
        showSuccess('Loyalty tier updated');
      } else {
        await pricingApi.createLoyaltyTier(payload);
        showSuccess('Loyalty tier created');
      }
      setEditingTier(null);
      setTierName('');
      setMinRentals('');
      setDiscountPercent('');
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to save loyalty tier');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Extras &amp; Loyalty Tiers</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage add-on rental extras (GPS, child seats, etc.) and client loyalty discount tiers.
          </p>
        </div>
        {tab === 'extras' ? (
          <ExportMenu
            filename="rental-extras.csv"
            title="Rental Extras"
            rows={extras}
            columns={[
              { header: 'Name', value: (ex) => ex.extraName },
              { header: 'Billing', value: (ex) => ex.pricingType },
              { header: 'Unit Price (EUR)', value: (ex) => ex.unitPrice },
              { header: 'Status', value: (ex) => (ex.isActive ? 'Active' : 'Inactive') },
            ]}
          />
        ) : (
          <ExportMenu
            filename="loyalty-tiers.csv"
            title="Loyalty Discount Tiers"
            rows={tiers}
            columns={[
              { header: 'Tier', value: (t) => t.tierName },
              { header: 'Min Completed Rentals', value: (t) => t.minCompletedRentals },
              { header: 'Discount (%)', value: (t) => t.discountPercent },
              { header: 'Status', value: (t) => (t.isActive ? 'Active' : 'Inactive') },
            ]}
          />
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('extras')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition ${
            tab === 'extras' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'
          }`}
        >
          Rental Extras ({extras.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('loyalty')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition ${
            tab === 'loyalty' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'
          }`}
        >
          Loyalty Tiers ({tiers.length})
        </button>
      </div>

      {tab === 'extras' ? (
        <div className="space-y-4">
          <form onSubmit={saveExtra} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
            <input
              type="text"
              placeholder="Extra name (e.g. Child Seat)"
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={pricingType}
              onChange={(e) => setPricingType(e.target.value as 'PerDay' | 'Flat')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="PerDay">Per Day</option>
              <option value="Flat">Flat Fee</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Unit Price (EUR)"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                {editingExtra ? 'Update' : 'Add Extra'}
              </button>
              {editingExtra && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingExtra(null);
                    setExtraName('');
                    setUnitPrice('');
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Billing</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={5} className="px-4 py-6 text-slate-500">Loading...</td></tr>
                ) : extras.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-6 text-slate-500">No rental extras yet.</td></tr>
                ) : (
                  extras.map((ex) => (
                    <tr key={ex.extraID} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{ex.extraName}</td>
                      <td className="px-4 py-3 text-slate-600">{ex.pricingType}</td>
                      <td className="px-4 py-3 text-slate-900">{ex.unitPrice} EUR</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ex.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {ex.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => { setEditingExtra(ex); setExtraName(ex.extraName); setPricingType(ex.pricingType); setUnitPrice(ex.unitPrice); }} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Edit2 className="h-4 w-4" /></button>
                          <button type="button" onClick={async () => { await pricingApi.toggleExtra(ex.extraID); await load(); }} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Power className="h-4 w-4" /></button>
                          <button type="button" onClick={() => setDeleteExtra(ex)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={saveTier} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
            <input
              type="text"
              placeholder="Tier name (e.g. Diamond)"
              value={tierName}
              onChange={(e) => setTierName(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min="1"
              placeholder="Min completed rentals"
              value={minRentals}
              onChange={(e) => setMinRentals(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="100"
              placeholder="Discount %"
              value={discountPercent}
              onChange={(e) => setDiscountPercent(e.target.value)}
              required
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                {editingTier ? 'Update' : 'Add Tier'}
              </button>
              {editingTier && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTier(null);
                    setTierName('');
                    setMinRentals('');
                    setDiscountPercent('');
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Min Completed Rentals</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tiers.map((t) => (
                  <tr key={t.tierID} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{t.tierName}</td>
                    <td className="px-4 py-3 text-slate-600">{t.minCompletedRentals}</td>
                    <td className="px-4 py-3 text-slate-900">{t.discountPercent}%</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${t.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {t.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button type="button" onClick={() => { setEditingTier(t); setTierName(t.tierName); setMinRentals(String(t.minCompletedRentals)); setDiscountPercent(t.discountPercent); }} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Edit2 className="h-4 w-4" /></button>
                        <button type="button" onClick={async () => { await pricingApi.toggleLoyaltyTier(t.tierID); await load(); }} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Power className="h-4 w-4" /></button>
                        <button type="button" onClick={() => setDeleteTier(t)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteExtra)}
        title="Delete rental extra?"
        message={`Delete "${deleteExtra?.extraName}"?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteExtra) return;
          try {
            await pricingApi.deleteExtra(deleteExtra.extraID);
            setDeleteExtra(null);
            await load();
          } catch (err) {
            showError(err instanceof ApiError ? err.message : 'Cannot delete extra');
          }
        }}
        onCancel={() => setDeleteExtra(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTier)}
        title="Delete loyalty tier?"
        message={`Delete "${deleteTier?.tierName}"?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteTier) return;
          try {
            await pricingApi.deleteLoyaltyTier(deleteTier.tierID);
            setDeleteTier(null);
            await load();
          } catch (err) {
            showError(err instanceof ApiError ? err.message : 'Cannot delete tier');
          }
        }}
        onCancel={() => setDeleteTier(null)}
      />
    </div>
  );
}
