import { Mail, RefreshCw, Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { adminApi, type EmailLogRow, type SettingRow } from './adminApi';

export function SettingsPage() {
  const { showSuccess, showError } = useToast();
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailLogRow[]>([]);
  const [emailLoading, setEmailLoading] = useState(true);
  const [emailStatusFilter, setEmailStatusFilter] = useState('');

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

  const loadEmailLogs = useCallback(async () => {
    setEmailLoading(true);
    try {
      const res = await adminApi.listEmailLogs({
        page: 1,
        pageSize: 20,
        deliveryStatus: emailStatusFilter || undefined,
      });
      setEmailLogs(res.data);
    } catch {
      // Settings table remains primary; toast already surfaces config errors.
    } finally {
      setEmailLoading(false);
    }
  }, [emailStatusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadEmailLogs();
  }, [loadEmailLogs]);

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

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Transactional Email Outbox</h2>
              <p className="text-xs text-slate-500">
                Recent password reset, booking, date-change, and verification notifications (SMTP or local outbox fallback).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={emailStatusFilter}
              onChange={(e) => setEmailStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All statuses</option>
              <option value="sent">Sent (SMTP)</option>
              <option value="logged">Logged (Dev fallback)</option>
              <option value="skipped_opt_out">Skipped (Opt-out)</option>
              <option value="failed">Failed</option>
            </select>
            <button
              type="button"
              onClick={loadEmailLogs}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Recipient</th>
                <th className="px-3 py-2.5">Event</th>
                <th className="px-3 py-2.5">Subject</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {emailLoading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-slate-500">Loading email logs...</td>
                </tr>
              ) : emailLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-slate-500">No transactional emails recorded yet.</td>
                </tr>
              ) : (
                emailLogs.map((log) => (
                  <tr key={log.emailLogID} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{log.recipientEmail}</div>
                      <div className="text-[11px] uppercase text-slate-400">{log.recipientType}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">{log.eventType}</td>
                    <td className="px-3 py-2.5 text-slate-800">{log.subject}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          log.deliveryStatus === 'sent'
                            ? 'bg-emerald-50 text-emerald-700'
                            : log.deliveryStatus === 'logged'
                              ? 'bg-blue-50 text-blue-700'
                              : log.deliveryStatus === 'skipped_opt_out'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {log.deliveryStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
