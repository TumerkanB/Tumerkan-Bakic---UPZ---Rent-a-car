import { Edit2, Plus, Power, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { adminApi, type CurrencyRow } from './adminApi';

export function CurrenciesPage() {
  const { showSuccess, showError } = useToast();
  const [rows, setRows] = useState<CurrencyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CurrencyRow | null>(null);
  const [currencyCode, setCurrencyCode] = useState('');
  const [currencyName, setCurrencyName] = useState('');
  const [rate, setRate] = useState('');
  const [isBase, setIsBase] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CurrencyRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.listCurrencies();
      setRows(res.data);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load currencies');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await adminApi.updateCurrency(editing.currencyCode, {
          currencyName,
          exchangeRateToBase: isBase ? 1 : Number(rate),
          isBase,
          isActive: Boolean(editing.isActive),
        });
        showSuccess('Currency updated');
      } else {
        await adminApi.createCurrency({
          currencyCode: currencyCode.toUpperCase(),
          currencyName,
          exchangeRateToBase: isBase ? 1 : Number(rate),
          isBase,
          isActive: true,
        });
        showSuccess('Currency added');
      }
      setEditing(null);
      setCurrencyCode('');
      setCurrencyName('');
      setRate('');
      setIsBase(false);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to save currency');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Currencies</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage accepted currencies and exchange rates relative to the base currency (EUR).
          </p>
        </div>
        <ExportMenu
          filename="currencies.csv"
          title="Currencies"
          rows={rows}
          columns={[
            { header: 'Code', value: (c) => c.currencyCode },
            { header: 'Name', value: (c) => c.currencyName },
            { header: 'Rate to Base', value: (c) => c.exchangeRateToBase },
            { header: 'Base', value: (c) => (c.isBase ? 'Yes' : 'No') },
            { header: 'Status', value: (c) => (c.isActive ? 'Active' : 'Inactive') },
          ]}
        />
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5">
        <input
          type="text"
          maxLength={3}
          placeholder="Code (e.g. USD)"
          value={currencyCode}
          disabled={Boolean(editing)}
          onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
          required
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
        />
        <input
          type="text"
          placeholder="Currency Name"
          value={currencyName}
          onChange={(e) => setCurrencyName(e.target.value)}
          required
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          step="0.000001"
          min="0.000001"
          placeholder="Rate to Base"
          value={isBase ? '1' : rate}
          disabled={isBase}
          onChange={(e) => setRate(e.target.value)}
          required
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isBase} onChange={(e) => setIsBase(e.target.checked)} />
          Base currency
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {editing ? 'Update' : 'Add'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setCurrencyCode('');
                setCurrencyName('');
                setRate('');
                setIsBase(false);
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
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Rate to Base</th>
              <th className="px-4 py-3">Base</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-slate-500">Loading...</td></tr>
            ) : (
              rows.map((c) => (
                <tr key={c.currencyCode} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{c.currencyCode}</td>
                  <td className="px-4 py-3 text-slate-700">{c.currencyName}</td>
                  <td className="px-4 py-3 text-slate-700">{c.exchangeRateToBase}</td>
                  <td className="px-4 py-3">
                    {c.isBase ? (
                      <span className="inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
                        Base
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${c.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {c.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(c);
                          setCurrencyCode(c.currencyCode);
                          setCurrencyName(c.currencyName);
                          setRate(c.exchangeRateToBase);
                          setIsBase(Boolean(c.isBase));
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await adminApi.toggleCurrency(c.currencyCode);
                            await load();
                          } catch (err) {
                            showError(err instanceof ApiError ? err.message : 'Failed to toggle currency');
                          }
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100"
                      >
                        <Power className="h-4 w-4" />
                      </button>
                      {!c.isBase && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete currency?"
        message={`Delete ${deleteTarget?.currencyCode}?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await adminApi.deleteCurrency(deleteTarget.currencyCode);
            setDeleteTarget(null);
            await load();
          } catch (err) {
            showError(err instanceof ApiError ? err.message : 'Cannot delete currency');
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
