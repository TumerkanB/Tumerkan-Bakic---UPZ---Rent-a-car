import { AlertTriangle, CheckCircle2, Clock, Eye, FileText, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { ApiError, resolveMediaUrl } from '../../lib/apiClient';
import type { GeoCountry } from '../auth/clientAuthApi';
import { deleteClientVerification, type AccountVerification } from './clientAccountApi';
import { getLicenceVerificationStatus, VerificationRequestForm } from './VerificationRequestForm';

interface ClientVerificationSectionProps {
  verifications: AccountVerification[];
  countries: GeoCountry[];
  onUpdated: () => Promise<void>;
}

const DOC_TYPE_LABELS: Record<AccountVerification['documentType'], string> = {
  DrivingLicence: 'Driving Licence',
  Passport: 'Passport',
  NationalID: 'National ID',
  Other: 'Other Document',
};

export function ClientVerificationSection({
  verifications,
  countries,
  onUpdated,
}: ClientVerificationSectionProps) {
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string } | null>(null);

  const today = new Date().toISOString().split('T')[0]!;
  const licenceStatus = getLicenceVerificationStatus(verifications);

  async function handleDelete(verificationID: number) {
    setMessage(null);
    setDeletingId(verificationID);
    try {
      await deleteClientVerification(verificationID);
      setMessage({ type: 'ok', text: 'Pending verification document removed.' });
      await onUpdated();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to remove verification document.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Identity &amp; driving licence verification</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Upload your driving licence and photo ID so our branch team can verify you before pickup.
            </p>
          </div>

          {licenceStatus.state === 'verified' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verified driver
            </span>
          ) : licenceStatus.state === 'pending' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
              <Clock className="h-3.5 w-3.5" />
              Pending review
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
              <AlertTriangle className="h-3.5 w-3.5" />
              Verification required
            </span>
          )}
        </div>

        {message && (
          <div
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              message.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {message.text}
          </div>
        )}

        {verifications.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            No verification documents on file yet. Submit your driving licence below to get verified.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {verifications.map((v) => {
              const expired = Boolean(v.expiryDate && v.expiryDate < today);
              const scanUrl = resolveMediaUrl(v.fileReference);
              return (
                <div
                  key={v.verificationID}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {scanUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            url: scanUrl,
                            title: `${DOC_TYPE_LABELS[v.documentType]} · ${v.documentID}`,
                          })
                        }
                        className="group relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                        title="Preview uploaded document"
                      >
                        <img src={scanUrl} alt={v.documentType} className="h-full w-full object-cover" />
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40 opacity-0 transition group-hover:opacity-100">
                          <Eye className="h-4 w-4 text-white" />
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400">
                        <FileText className="h-5 w-5" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                        <span>{DOC_TYPE_LABELS[v.documentType]}</span>
                        <span className="font-mono text-xs text-slate-600">{v.documentID}</span>
                        {expired && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                            <AlertTriangle className="h-3 w-3" />
                            Expired
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {v.documentCountry ?? '—'}
                        {v.attribute ? ` · ${v.attribute}` : ''}
                        {v.issueDate ? ` · Issued ${v.issueDate}` : ''}
                        {v.expiryDate ? ` · Expires ${v.expiryDate}` : ''}
                      </div>
                      {scanUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              url: scanUrl,
                              title: `${DOC_TYPE_LABELS[v.documentType]} · ${v.documentID}`,
                            })
                          }
                          className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          <Eye className="h-3 w-3" />
                          View uploaded photo
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {v.isVerified === 1 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verified
                      </span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                          <Clock className="h-3.5 w-3.5" />
                          Pending verification
                        </span>
                        <button
                          type="button"
                          disabled={deletingId === v.verificationID}
                          onClick={() => handleDelete(v.verificationID)}
                          title="Remove pending submission"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Submit new verification document */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="text-sm font-semibold text-slate-900">Submit a document for verification</h3>
        <p className="mt-0.5 mb-4 text-xs text-slate-500">
          Submitted documents stay pending until verified by staff. Clear photos speed up approval.
        </p>

        <VerificationRequestForm countries={countries} onSubmitted={onUpdated} />
      </div>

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
