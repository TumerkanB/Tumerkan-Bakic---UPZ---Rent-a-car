import { Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { adminApi, type TaxRuleRow } from './adminApi';

export function TaxRulesPage() {
  const { showSuccess, showError } = useToast();
  const [rows, setRows] = useState<TaxRuleRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { taxName: string; ratePercent: string }>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.listTaxRules();
      setRows(res.data);
      const next: Record<string, { taxName: string; ratePercent: string }> = {};
      for (const r of res.data) {
        next[r.appliesTo] = { taxName: r.taxName, ratePercent: r.ratePercent };
      }
      setDrafts(next);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load tax rules');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSave(appliesTo: string) {
    const draft = drafts[appliesTo];
    if (!draft) return;
    setSavingKey(appliesTo);
    try {
      await adminApi.updateTaxRule(appliesTo, {
        taxName: draft.taxName,
        ratePercent: Number(draft.ratePercent),
      });
      showSuccess(`Updated tax rule for ${appliesTo}`);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to update tax rule');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Tax Rules</h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure tax labels and rates applied per reservation charge category.
          </p>
        </div>
        <ExportMenu
          filename="tax-rules.csv"
          title="Tax Rules"
          rows={rows}
          columns={[
            { header: 'Charge Type', value: (r) => r.appliesTo },
            { header: 'Tax Name', value: (r) => r.taxName },
            { header: 'Rate (%)', value: (r) => r.ratePercent },
          ]}
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Charge Type</th>
              <th className="px-4 py-3">Tax Name</th>
              <th className="px-4 py-3 w-40">Rate (%)</th>
              <th className="px-4 py-3 text-right w-28">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={4} className="px-4 py-6 text-slate-500">Loading tax rules...</td></tr>
            ) : (
              rows.map((r) => {
                const draft = drafts[r.appliesTo] ?? { taxName: r.taxName, ratePercent: r.ratePercent };
                return (
                  <tr key={r.appliesTo} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{r.appliesTo}</td>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        value={draft.taxName}
                        onChange={(e) =>
                          setDrafts((d) => ({ ...d, [r.appliesTo]: { ...draft, taxName: e.target.value } }))
                        }
                        className="w-full max-w-xs rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={draft.ratePercent}
                        onChange={(e) =>
                          setDrafts((d) => ({ ...d, [r.appliesTo]: { ...draft, ratePercent: e.target.value } }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={savingKey === r.appliesTo}
                        onClick={() => handleSave(r.appliesTo)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
