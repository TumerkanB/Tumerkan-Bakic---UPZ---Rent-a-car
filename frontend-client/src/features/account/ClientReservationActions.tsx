import { Calendar, CheckCircle2, Clock, CreditCard, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/apiClient';
import {
  cancelClientReservation,
  requestClientDateChange,
  type AccountReservation,
} from './clientAccountApi';

interface ClientReservationActionsProps {
  reservation: AccountReservation;
  onUpdated: () => Promise<void>;
  onPayOnline?: (reservation: AccountReservation, type: 'Deposit' | 'Payment') => void;
}

function toInputDateTime(mysqlOrIso: string): string {
  const trimmed = mysqlOrIso.trim();
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(trimmed);
  if (m) return `${m[1]}T${m[2]}`;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function ClientReservationActions({ reservation: r, onUpdated, onPayOnline }: ClientReservationActionsProps) {
  const [mode, setMode] = useState<'none' | 'cancel' | 'dateChange'>('none');
  const [cancelReason, setCancelReason] = useState('');
  const [startDate, setStartDate] = useState(() => toInputDateTime(r.requestedStartDate ?? r.startDate));
  const [endDate, setEndDate] = useState(() => toInputDateTime(r.requestedEndDate ?? r.endDate));
  const [changeReason, setChangeReason] = useState(r.dateChangeReason ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canRequestDateChange = r.status === 'Pending' || r.status === 'Active';
  const canCancel = r.status === 'Pending';

  const isConfirmedOrOngoing =
    r.status === 'Active' ||
    r.status === 'Completed' ||
    (r.status === 'Pending' && Boolean(r.confirmedAt));
  const remainingDeposit =
    r.status === 'Pending' || r.status === 'Active'
      ? Math.max(0, Math.round((Number(r.depositAmount ?? 0) - Number(r.depositHeld ?? 0)) * 100) / 100)
      : 0;
  const remainingBalance = Math.max(0, Math.round(Number(r.balance ?? 0) * 100) / 100);
  const canPayDeposit = Boolean(onPayOnline && isConfirmedOrOngoing && remainingDeposit > 0);
  const canPayBalance = Boolean(onPayOnline && isConfirmedOrOngoing && remainingBalance > 0);

  if (!canRequestDateChange && !canCancel && !r.dateChangeStatus && !canPayDeposit && !canPayBalance) {
    return null;
  }

  async function handleCancelSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!cancelReason.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a cancellation reason.' });
      return;
    }
    setSubmitting(true);
    try {
      await cancelClientReservation(r.reservationID, cancelReason.trim());
      setMode('none');
      setCancelReason('');
      await onUpdated();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to cancel reservation.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDateChangeSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!startDate || !endDate) {
      setFeedback({ type: 'err', text: 'Please select both pick-up and return dates.' });
      return;
    }
    if (new Date(endDate) <= new Date(startDate)) {
      setFeedback({ type: 'err', text: 'Return date and time must be after pick-up.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await requestClientDateChange(r.reservationID, {
        startDate,
        endDate,
        reason: changeReason.trim() || undefined,
      });
      setMode('none');
      setFeedback({
        type: 'ok',
        text: `Date change requested (est. €${Number(res.estimatedPrice).toFixed(2)}). Waiting for admin approval.`,
      });
      await onUpdated();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to submit date change request.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
      {r.dateChangeStatus === 'Pending' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950">
          <Clock className="h-3.5 w-3.5 shrink-0 text-blue-600" />
          <span>
            Date change requested: <strong>{formatDateTime(r.requestedStartDate)}</strong> →{' '}
            <strong>{formatDateTime(r.requestedEndDate)}</strong>
            {r.dateChangeReason ? ` (${r.dateChangeReason})` : ''} — awaiting admin approval.
          </span>
        </div>
      )}

      {r.dateChangeStatus === 'Approved' && (
        <div className="flex items-center gap-2 text-xs text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>
            Date change approved{r.dateChangeNote ? `: ${r.dateChangeNote}` : '.'}
          </span>
        </div>
      )}

      {r.dateChangeStatus === 'Rejected' && (
        <div className="flex items-center gap-2 text-xs text-red-700">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Date change declined{r.dateChangeNote ? `: ${r.dateChangeNote}` : '.'}
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {mode === 'none' && (canPayDeposit || canPayBalance || canRequestDateChange || canCancel) && (
        <div className="flex flex-wrap items-center gap-2">
          {canPayDeposit && (
            <button
              type="button"
              onClick={() => onPayOnline?.(r, 'Deposit')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay deposit (€{remainingDeposit.toFixed(2)})
            </button>
          )}
          {canPayBalance && (
            <button
              type="button"
              onClick={() => onPayOnline?.(r, 'Payment')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay balance (€{remainingBalance.toFixed(2)})
            </button>
          )}
          {canRequestDateChange && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setStartDate(toInputDateTime(r.requestedStartDate ?? r.startDate));
                setEndDate(toInputDateTime(r.requestedEndDate ?? r.endDate));
                setMode('dateChange');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Calendar className="h-3.5 w-3.5" />
              {r.dateChangeStatus === 'Pending' ? 'Update date request' : 'Request date change'}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setMode('cancel');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel reservation
            </button>
          )}
        </div>
      )}

      {mode === 'dateChange' && (
        <form
          onSubmit={handleDateChangeSubmit}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
        >
          <div className="text-xs font-semibold text-slate-800">
            Request new dates{r.status === 'Active' ? ' (active rental return date)' : ''}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Pick-up date &amp; time</label>
              <input
                type="datetime-local"
                required
                disabled={r.status === 'Active'}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Return date &amp; time</label>
              <input
                type="datetime-local"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Reason (optional)</label>
            <input
              type="text"
              maxLength={255}
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              placeholder="e.g. Flight changed, extending trip by 1 day"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode('none')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? 'Sending...' : 'Send request'}
            </button>
          </div>
        </form>
      )}

      {mode === 'cancel' && (
        <form
          onSubmit={handleCancelSubmit}
          className="space-y-3 rounded-lg border border-red-200 bg-red-50/70 p-3.5"
        >
          <div className="text-xs font-semibold text-red-900">Cancel reservation #{r.reservationID}</div>
          <p className="text-xs text-red-800">
            Free cancellation up to 24 hours before pick-up; late cancellations may incur a 1-day cancellation fee.
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-red-900">Cancellation reason *</label>
            <input
              type="text"
              required
              maxLength={255}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Travel plans changed"
              className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode('none')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Keep reservation
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {submitting ? 'Cancelling...' : 'Confirm cancellation'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
