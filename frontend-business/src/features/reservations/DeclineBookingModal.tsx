import { X, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/apiClient';
import { declineReservation } from './reservationsApi';

const DECLINE_PRESETS = [
  'Vehicle unavailable',
  'Identity mismatch',
  'Dates conflict',
  'Unverified or expired driving licence',
  'Maintenance required',
] as const;

interface DeclineBookingModalProps {
  reservationID: number;
  summaryLabel?: string;
  onClose: () => void;
  onDeclined: () => void;
}

export function DeclineBookingModal({
  reservationID,
  summaryLabel,
  onClose,
  onDeclined,
}: DeclineBookingModalProps) {
  const [reason, setReason] = useState<string>(DECLINE_PRESETS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Please select or enter a decline reason.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await declineReservation(reservationID, trimmed);
      onDeclined();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to decline reservation');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-red-600">
              <XCircle className="h-3.5 w-3.5" />
              Decline Booking
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900">
              Decline Reservation #{reservationID}
            </h2>
            {summaryLabel && <p className="text-xs text-slate-500">{summaryLabel}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-700">Quick preset reasons</div>
            <div className="flex flex-wrap gap-1.5">
              {DECLINE_PRESETS.map((preset) => {
                const active = reason.trim() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReason(preset)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-red-600 bg-red-50 text-red-700'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Reason shown on booking record
            </label>
            <textarea
              rows={2}
              required
              maxLength={220}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter reason for declining this request..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Cancels the pending request immediately without billing any customer cancellation fee.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Keep pending
            </button>
            <button
              type="submit"
              disabled={submitting || !reason.trim()}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {submitting ? 'Declining...' : 'Decline booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
