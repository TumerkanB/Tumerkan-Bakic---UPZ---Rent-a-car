import { FileText, Printer, X } from 'lucide-react';
import { useEffect } from 'react';
import { printClientInvoiceDocument } from '../../lib/exportPrint';
import type { AccountInvoiceDetailResponse } from './clientAccountApi';

interface ClientInvoiceModalProps {
  detail: AccountInvoiceDetailResponse | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export function ClientInvoiceModal({ detail, loading, error, onClose }: ClientInvoiceModalProps) {
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const inv = detail?.invoice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-900">
                {inv ? `${inv.invoiceType} ${inv.invoiceNumber}` : 'Invoice Details'}
              </h2>
              {inv && (
                <p className="text-xs text-slate-500">
                  Reservation #{inv.reservationID} · Issued {new Date(inv.issuedAt).toLocaleString()}
                </p>
              )}
            </div>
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

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading invoice document...</div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : detail && inv ? (
          <div className="space-y-4">
            {inv.status === 'Voided' && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                This document has been voided{inv.voidReason ? `: ${inv.voidReason}` : '.'}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                <div className="font-semibold uppercase tracking-wide text-slate-500 text-[10px]">Bill To</div>
                <div className="font-semibold text-slate-900">{inv.customerName}</div>
                {inv.customerEmail && <div className="text-slate-600">{inv.customerEmail}</div>}
                {inv.customerAddress && <div className="text-slate-600">{inv.customerAddress}</div>}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                <div className="font-semibold uppercase tracking-wide text-slate-500 text-[10px]">Document Info</div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      inv.status === 'Issued'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {inv.status}
                  </span>
                </div>
                {inv.brandName && inv.modelName && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Vehicle</span>
                    <span className="font-medium text-slate-900 text-right">
                      {inv.brandName} {inv.modelName} {inv.carPlate ? `(${inv.carPlate})` : ''}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Currency</span>
                  <span className="font-medium text-slate-900">{inv.currencyCode}</span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit</th>
                    <th className="px-3 py-2 text-right">Tax</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.lines.map((line) => (
                    <tr key={line.lineID}>
                      <td className="px-3 py-2 font-mono text-slate-500">{line.lineNo}</td>
                      <td className="px-3 py-2 text-slate-800">{line.description}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{line.quantity}</td>
                      <td className="px-3 py-2 text-right text-slate-700">
                        €{Number(line.unitAmount).toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-500">
                        {Number(line.taxRatePercent ?? 0).toFixed(1)}% (€{Number(line.taxAmount).toFixed(2)})
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        €{Number(line.amount).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ml-auto max-w-xs space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-medium text-slate-900">€{Number(inv.subtotal).toFixed(2)}</span>
              </div>
              {Number(inv.discount ?? 0) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount included</span>
                  <span className="font-medium">-€{Number(inv.discount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Tax total</span>
                <span className="font-medium text-slate-900">€{Number(inv.taxTotal).toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                <span>Total</span>
                <span>
                  €{Number(inv.total).toFixed(2)} {inv.currencyCode}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => printClientInvoiceDocument(detail)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
