import { AlertTriangle, CheckCircle2, Eye, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError, resolveMediaUrl } from '../../lib/apiClient';
import {
  approveVerification,
  fetchUnverifiedDocuments,
  rejectVerification,
  updateVerification,
  type UnverifiedDocRow,
} from './clientsApi';

type QueueStatusTab = 'pending' | 'verified' | 'all';

export function VerificationQueuePage() {
  const { showSuccess, showError } = useToast();
  const [statusTab, setStatusTab] = useState<QueueStatusTab>('pending');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [docs, setDocs] = useState<UnverifiedDocRow[]>([]);
  const [counts, setCounts] = useState({ total: 0, pending: 0, verified: 0 });
  const [loading, setLoading] = useState(true);
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetchUnverifiedDocuments(statusTab, searchQuery)
      .then((res) => {
        setDocs(res.data);
        if (res.counts) {
          setCounts(res.counts);
        }
      })
      .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed to load queue'))
      .finally(() => setLoading(false));
  }, [statusTab, searchQuery, showError]);

  useEffect(() => {
    load();
  }, [load]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
  }

  const today = new Date().toISOString().split('T')[0]!;

  const tabs: { id: QueueStatusTab; label: string; count: number }[] = [
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'verified', label: 'Verified', count: counts.verified },
    { id: 'all', label: 'All', count: counts.total },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Document Verification Queue</h1>
          <p className="text-sm text-slate-500">Review, inspect scans, and approve or revoke client driving licences and IDs.</p>
        </div>
        <ExportMenu
          filename={`verifications-${statusTab}.csv`}
          title={`Verification Documents (${statusTab})`}
          rows={docs}
          columns={[
            { header: 'Client', value: (d) => d.clientName },
            { header: 'Email', value: (d) => d.email },
            { header: 'Type', value: (d) => d.documentType },
            { header: 'Document #', value: (d) => d.documentID },
            { header: 'Country', value: (d) => d.documentCountry ?? '' },
            { header: 'Issue Date', value: (d) => d.issueDate ?? '' },
            { header: 'Expiry Date', value: (d) => d.expiryDate ?? '' },
            { header: 'Status', value: (d) => (d.isVerified === 1 ? 'Verified' : 'Pending') },
            { header: 'Verified By', value: (d) => d.verifiedBy ?? '' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          {tabs.map((t) => {
            const active = statusTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setRejectingId(null);
                  setStatusTab(t.id);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                    active ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              if (!val.trim()) setSearchQuery('');
            }}
            placeholder="Search client, email or doc ID..."
            className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Search
          </button>
        </form>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading queue...
        </div>
      ) : docs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {statusTab === 'pending'
            ? 'No unverified documents waiting for review.'
            : 'No verification documents match the current filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {docs.map((d) => {
            const expired = Boolean(d.expiryDate && d.expiryDate < today);
            const scanUrl = resolveMediaUrl(d.fileReference);
            const verified = d.isVerified === 1;
            return (
              <div
                key={d.verificationID}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {scanUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          url: scanUrl,
                          title: `${d.clientName} · ${d.documentType} (${d.documentID})`,
                        })
                      }
                      className="group relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                      title="Preview uploaded scan"
                    >
                      <img src={scanUrl} alt={d.documentType} className="h-full w-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40 opacity-0 transition group-hover:opacity-100">
                        <Eye className="h-4 w-4 text-white" />
                      </span>
                    </button>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/clients/${d.clientID}`}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        {d.clientName}
                      </Link>
                      <span className="text-xs text-slate-500">({d.email})</span>
                      {verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified
                        </span>
                      ) : (
                        <StatusBadge status="Pending" />
                      )}
                      {expired && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                          <AlertTriangle className="h-3 w-3" />
                          Expired ({d.expiryDate})
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      <strong>{d.documentType}</strong> · <span className="font-mono">{d.documentID}</span> ·{' '}
                      {d.documentCountry ?? '—'} · Issue: {d.issueDate ?? '—'} · Expiry: {d.expiryDate ?? '—'}
                      {d.attribute ? ` · Note: ${d.attribute}` : ''}
                      {d.verifiedBy ? ` · Verified by ${d.verifiedBy}` : ''}
                    </div>
                    {scanUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            url: scanUrl,
                            title: `${d.clientName} · ${d.documentType} (${d.documentID})`,
                          })
                        }
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                      >
                        <Eye className="h-3 w-3" />
                        Inspect uploaded scan
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {verified ? (
                    d.documentCountryID ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateVerification(d.verificationID, {
                            documentType: d.documentType as 'DrivingLicence' | 'Passport' | 'NationalID' | 'Other',
                            documentID: d.documentID,
                            documentCountryID: d.documentCountryID!,
                            attribute: d.attribute,
                            issueDate: d.issueDate,
                            expiryDate: d.expiryDate,
                            fileReference: d.fileReference ?? null,
                            isVerified: false,
                          })
                            .then(() => {
                              showSuccess('Document marked unverified');
                              load();
                            })
                            .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed'))
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Unverify
                      </button>
                    ) : null
                  ) : rejectingId === d.verificationID ? (
                    <>
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Rejection note..."
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={!reason.trim()}
                        onClick={() =>
                          rejectVerification(d.verificationID, reason.trim())
                            .then(() => {
                              setRejectingId(null);
                              setReason('');
                              showSuccess('Document rejected with note');
                              load();
                            })
                            .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed'))
                        }
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          approveVerification(d.verificationID)
                            .then(() => {
                              showSuccess('Document approved');
                              load();
                            })
                            .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed'))
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId(d.verificationID);
                          setReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="relative max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="text-sm font-semibold text-slate-900">{previewDoc.title}</div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                aria-label="Close preview"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[75vh] items-center justify-center bg-slate-950 p-4">
              <img src={previewDoc.url} alt={previewDoc.title} className="max-h-[68vh] w-auto rounded object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
