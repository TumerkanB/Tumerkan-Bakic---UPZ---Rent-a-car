import { Plus, Power, Trash2, Edit2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { fetchAllPaged } from '../../lib/exportUtils';
import { fetchCategories, type CategoryItem } from '../fleet/fleetApi';
import { pricingApi, type PromoCodeRow } from './pricingApi';

export function PromosPage() {
  const { showSuccess, showError } = useToast();
  const [rows, setRows] = useState<PromoCodeRow[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<PromoCodeRow | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PromoCodeRow | null>(null);

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'Percent' | 'Fixed'>('Percent');
  const [discountValue, setDiscountValue] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validTo, setValidTo] = useState('');
  const [minDays, setMinDays] = useState('1');
  const [maxUses, setMaxUses] = useState('');
  const [categoryID, setCategoryID] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, catRes] = await Promise.all([
        pricingApi.listPromos({ page, pageSize: 20, q: search, isActive: activeFilter }),
        fetchCategories(),
      ]);
      setRows(res.data);
      setTotal(res.pagination.total);
      setCategories(catRes.items);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load promo codes');
    } finally {
      setLoading(false);
    }
  }, [page, search, activeFilter, showError]);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setCode('');
    setDescription('');
    setDiscountType('Percent');
    setDiscountValue('10');
    setValidFrom('');
    setValidTo('');
    setMinDays('1');
    setMaxUses('');
    setCategoryID('');
    setIsActive(true);
    setShowForm(true);
  }

  function openEdit(row: PromoCodeRow) {
    setEditing(row);
    setCode(row.code);
    setDescription(row.description ?? '');
    setDiscountType(row.discountType);
    setDiscountValue(row.discountValue);
    setValidFrom(row.validFrom);
    setValidTo(row.validTo);
    setMinDays(String(row.minDays));
    setMaxUses(row.maxUses ? String(row.maxUses) : '');
    setCategoryID(row.categoryID ? String(row.categoryID) : '');
    setIsActive(Boolean(row.isActive));
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      code,
      description: description || null,
      discountType,
      discountValue: Number(discountValue),
      validFrom,
      validTo,
      minDays: Number(minDays || 1),
      maxUses: maxUses ? Number(maxUses) : null,
      categoryID: categoryID ? Number(categoryID) : null,
      isActive,
    };
    try {
      if (editing) {
        await pricingApi.updatePromo(editing.promoCodeID, payload);
        showSuccess('Promo code updated');
      } else {
        await pricingApi.createPromo(payload);
        showSuccess('Promo code created');
      }
      setShowForm(false);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to save promo code');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(row: PromoCodeRow) {
    try {
      await pricingApi.togglePromo(row.promoCodeID);
      showSuccess(`Promo ${row.code} ${row.isActive ? 'deactivated' : 'activated'}`);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to update status');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await pricingApi.deletePromo(deleteTarget.promoCodeID);
      showSuccess('Promo code deleted');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Cannot delete promo code');
    }
  }

  const columns: ColumnDef<PromoCodeRow>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (r) => <span className="font-mono font-semibold text-slate-900">{r.code}</span>,
      csvValue: (r) => r.code,
    },
    {
      key: 'discount',
      header: 'Discount',
      render: (r) => (r.discountType === 'Percent' ? `${r.discountValue}%` : `${r.discountValue} EUR`),
      csvValue: (r) => (r.discountType === 'Percent' ? `${r.discountValue}%` : `${r.discountValue} EUR`),
    },
    {
      key: 'validity',
      header: 'Validity',
      render: (r) => `${r.validFrom} → ${r.validTo}`,
      csvValue: (r) => `${r.validFrom} to ${r.validTo}`,
    },
    { key: 'category', header: 'Category', render: (r) => r.categoryName ?? 'All', csvValue: (r) => r.categoryName ?? 'All' },
    {
      key: 'uses',
      header: 'Uses',
      render: (r) => `${r.timesUsed} / ${r.maxUses ?? '∞'}`,
      csvValue: (r) => `${r.timesUsed} / ${r.maxUses ?? 'Unlimited'}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
            r.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {r.isActive ? 'Active' : 'Inactive'}
        </span>
      ),
      csvValue: (r) => (r.isActive ? 'Active' : 'Inactive'),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
            title="Edit"
          >
            <Edit2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleToggle(r)}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
            title={r.isActive ? 'Deactivate' : 'Activate'}
          >
            <Power className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
            title="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Promo Codes</h1>
          <p className="mt-1 text-sm text-slate-500">Create percentage or fixed discount codes for rentals.</p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          New Promo Code
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {editing ? `Edit ${editing.code}` : 'Create Promo Code'}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code *</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
                placeholder="SUMMER20"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Discount Type *</label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'Percent' | 'Fixed')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Percent">Percent (%)</option>
                <option value="Fixed">Fixed (EUR)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Value *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
              <select
                value={categoryID}
                onChange={(e) => setCategoryID(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Any category</option>
                {categories.map((c) => (
                  <option key={c.categoryID} value={c.categoryID}>
                    {c.categoryName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Valid From *</label>
              <input
                type="date"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Valid To *</label>
              <input
                type="date"
                value={validTo}
                onChange={(e) => setValidTo(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Min Days</label>
              <input
                type="number"
                min="1"
                value={minDays}
                onChange={(e) => setMinDays(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Max Uses (blank = unlimited)</label>
              <input
                type="number"
                min="1"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Promo'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.promoCodeID}
        page={page}
        pageSize={20}
        total={total}
        loading={loading}
        search={search}
        searchPlaceholder="Search promo code or description..."
        exportFilename="promo-codes.csv"
        exportTitle="Promo Codes"
        onExportAll={() =>
          fetchAllPaged((p, ps) =>
            pricingApi.listPromos({ page: p, pageSize: ps, q: search, isActive: activeFilter }).then((res) => ({
              items: res.data,
              total: res.pagination.total,
            })),
          )
        }
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        onPageChange={setPage}
        filters={
          <select
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="1">Active</option>
            <option value="0">Inactive</option>
          </select>
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete promo code?"
        message={`Delete ${deleteTarget?.code}? If already used on reservations, deactivate it instead.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
