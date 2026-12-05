import { Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, resolveMediaUrl } from '../../lib/apiClient';
import type { GeoCountry } from '../auth/clientAuthApi';
import {
  submitClientVerification,
  uploadClientDocumentPhoto,
  type AccountVerification,
} from './clientAccountApi';

export type LicenceVerificationStatus =
  | { state: 'verified'; doc: AccountVerification }
  | { state: 'expires_before_return'; doc: AccountVerification }
  | { state: 'pending'; doc: AccountVerification }
  | { state: 'missing' };

export function getLicenceVerificationStatus(
  verifications: AccountVerification[],
  rentalEndDate?: string,
): LicenceVerificationStatus {
  const today = new Date().toISOString().split('T')[0]!;
  const requiredUntil =
    rentalEndDate && /^\d{4}-\d{2}-\d{2}/.test(rentalEndDate) ? rentalEndDate.slice(0, 10) : today;

  const licences = verifications.filter((v) => v.documentType === 'DrivingLicence');
  const verifiedValidForRental = licences.find(
    (v) => v.isVerified === 1 && (!v.expiryDate || v.expiryDate >= requiredUntil),
  );
  if (verifiedValidForRental) {
    return { state: 'verified', doc: verifiedValidForRental };
  }

  const verifiedActiveToday = licences.find(
    (v) => v.isVerified === 1 && (!v.expiryDate || v.expiryDate >= today),
  );
  if (verifiedActiveToday) {
    return { state: 'expires_before_return', doc: verifiedActiveToday };
  }

  const pendingLicence = licences.find((v) => v.isVerified === 0);
  if (pendingLicence) {
    return { state: 'pending', doc: pendingLicence };
  }

  return { state: 'missing' };
}

interface VerificationRequestFormProps {
  countries: GeoCountry[];
  onSubmitted: () => Promise<void> | void;
  onCancel?: () => void;
  compact?: boolean;
  submitLabel?: string;
}

export function VerificationRequestForm({
  countries,
  onSubmitted,
  onCancel,
  compact = false,
  submitLabel = 'Submit for verification',
}: VerificationRequestFormProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [documentType, setDocumentType] = useState<AccountVerification['documentType']>('DrivingLicence');
  const [documentID, setDocumentID] = useState('');
  const [documentCountryID, setDocumentCountryID] = useState('');
  const [attribute, setAttribute] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [fileReference, setFileReference] = useState('');

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setMessage(null);
    setUploading(true);
    try {
      const uploaded = await uploadClientDocumentPhoto(file);
      setFileReference(uploaded.url);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to upload document image.',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    if (!documentID.trim() || !documentCountryID) {
      setMessage({ type: 'err', text: 'Document number and issuing country are required.' });
      return;
    }

    if (documentType === 'DrivingLicence' && (!issueDate || !expiryDate)) {
      setMessage({ type: 'err', text: 'Driving licence requires both issue date and expiry date.' });
      return;
    }

    if (issueDate && expiryDate && expiryDate <= issueDate) {
      setMessage({ type: 'err', text: 'Expiry date must be later than the issue date.' });
      return;
    }

    setSubmitting(true);
    try {
      await submitClientVerification({
        documentType,
        documentID: documentID.trim(),
        documentCountryID: Number(documentCountryID),
        attribute: attribute.trim() || undefined,
        issueDate: issueDate || undefined,
        expiryDate: expiryDate || undefined,
        fileReference: fileReference || undefined,
      });

      setDocumentID('');
      setAttribute('');
      setIssueDate('');
      setExpiryDate('');
      setFileReference('');
      setMessage({
        type: 'ok',
        text: 'Verification requested! Our team will review your document shortly.',
      });
      await onSubmitted();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to submit verification request.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const uploadedPreviewUrl = resolveMediaUrl(fileReference);
  const gridColsClass = compact ? 'grid-cols-1 gap-3 sm:grid-cols-2' : 'grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';
  const fullSpanClass = compact ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3';

  return (
    <div className="space-y-3">
      {message && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-medium ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className={`grid ${gridColsClass}`}>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Document type *</label>
          <select
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value as AccountVerification['documentType'])}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs sm:text-sm"
          >
            <option value="DrivingLicence">Driving Licence</option>
            <option value="Passport">Passport</option>
            <option value="NationalID">National ID</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Document number *</label>
          <input
            type="text"
            required
            value={documentID}
            onChange={(e) => setDocumentID(e.target.value)}
            placeholder="e.g. DL-9482012"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm"
          />
        </div>

        <div className={compact ? 'sm:col-span-2' : ''}>
          <label className="mb-1 block text-xs font-medium text-slate-700">Issuing country *</label>
          <select
            required
            value={documentCountryID}
            onChange={(e) => setDocumentCountryID(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs sm:text-sm"
          >
            <option value="">Select country...</option>
            {countries.map((c) => (
              <option key={c.countryID} value={c.countryID}>
                {c.countryName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Issue date {documentType === 'DrivingLicence' ? '*' : ''}
          </label>
          <input
            type="date"
            required={documentType === 'DrivingLicence'}
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Expiry date {documentType === 'DrivingLicence' ? '*' : ''}
          </label>
          <input
            type="date"
            required={documentType === 'DrivingLicence'}
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm"
          />
        </div>

        <div className={compact ? 'sm:col-span-2' : ''}>
          <label className="mb-1 block text-xs font-medium text-slate-700">Category / notes</label>
          <input
            type="text"
            value={attribute}
            onChange={(e) => setAttribute(e.target.value)}
            placeholder="e.g. Category B"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs sm:text-sm"
          />
        </div>

        <div className={fullSpanClass}>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Document photo or scan (JPG, PNG, WEBP up to 5 MB)
          </label>
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : uploadedPreviewUrl ? 'Replace photo' : 'Upload document photo'}
            </button>

            {uploadedPreviewUrl && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                <img
                  src={uploadedPreviewUrl}
                  alt="Uploaded document preview"
                  className="h-6 w-9 rounded object-cover"
                />
                <span>Photo attached</span>
                <button
                  type="button"
                  onClick={() => setFileReference('')}
                  className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
                  title="Clear uploaded photo"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className={`${fullSpanClass} flex flex-wrap items-center justify-end gap-2 pt-1`}>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          )}
          <button
            type="submit"
            disabled={submitting || uploading}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:text-sm"
          >
            {submitting ? 'Submitting...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
