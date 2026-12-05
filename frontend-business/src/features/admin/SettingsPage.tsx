import { Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { adminApi, type SettingRow } from './adminApi';

export function SettingsPage() {
  const { showSuccess, showError } = useToast();
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.listSettings();
      setRows(res.data);
      const next: Record<string, string> = {};
      for (const r of res.data) next[r.settingKey] = r.settingValue;
      setDrafts(next);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSave(row: SettingRow) {
    setSavingKey(row.settingKey);
    try {
      await adminApi.updateSetting(row.settingKey, {
        settingValue: Number(drafts[row.settingKey]),
      });
      showSuccess(`Saved ${row.settingKey}`);
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to update setting');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">System Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Database-enforced business parameters used by stored procedures and triggers.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Key</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3 w-40">Value</th>
              <th className="px-4 py-3 text-right w-28">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={4} className="px-4 py-6 text-slate-500">Loading settings...</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.settingKey} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">{r.settingKey}</td>
                  <td className="px-4 py-3 text-slate-600">{r.description ?? '—'}</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={drafts[r.settingKey] ?? r.settingValue}
                      onChange={(e) => setDrafts((d) => ({ ...d, [r.settingKey]: e.target.value }))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={savingKey === r.settingKey}
                      onClick={() => handleSave(r)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
