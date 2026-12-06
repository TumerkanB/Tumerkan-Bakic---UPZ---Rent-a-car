import { Eye, Printer, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { printConditionReportDocument } from '../../lib/printDocuments';
import {
  fetchConditionReportDetail,
  fetchConditionReports,
  type ConditionReportDetailPayload,
} from './reservationsApi';

export function ConditionReportsPage() {
  const { showError } = useToast();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchConditionReports>>['data']>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ConditionReportDetailPayload | null>(null);
  const [printingId, setPrintingId] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchConditionReports(q || undefined)
      .then((res) => setRows(res.data))
      .finally(() => setLoading(false));
  }, [q]);

  async function handleView(conditionID: number) {
    try {
      const d = await fetchConditionReportDetail(conditionID);
      setDetail(d);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load inspection details');
    }
  }

  async function handlePrint(conditionID: number) {
    setPrintingId(conditionID);
    try {
      const d = await fetchConditionReportDetail(conditionID);
      printConditionReportDocument(d);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load inspection report for printing');
    } finally {
      setPrintingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Condition Reports</h1>
          <p className="text-sm text-slate-500">Immutable pick-up and return vehicle inspection records.</p>
        </div>
        <ExportMenu
          filename="condition-reports.csv"
          title="Vehicle Condition Reports"
          rows={rows}
          columns={[
            { header: 'Condition #', value: (r) => r.conditionID },
            { header: 'Reservation #', value: (r) => r.reservationID },
            { header: 'Stage', value: (r) => r.stage },
            { header: 'Client', value: (r) => r.clientName ?? '' },
            { header: 'Vehicle', value: (r) => `${r.brandName} ${r.modelName}` },
            { header: 'Plate', value: (r) => r.plate },
            { header: 'Mileage (km)', value: (r) => r.mileage },
            { header: 'Fuel (%)', value: (r) => r.fuelPercent },
            { header: 'Clean', value: (r) => (r.isClean === 1 ? 'Yes' : 'No') },
            { header: 'Photos', value: (r) => r.photoCount },
            { header: 'Recorded At', value: (r) => r.recordedAt },
          ]}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by plate, client, or reservation #..."
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading...</div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No condition reports found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Reservation</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Client / Vehicle</th>
                  <th className="px-4 py-3">Mileage / Fuel</th>
                  <th className="px-4 py-3">Clean</th>
                  <th className="px-4 py-3">Photos</th>
                  <th className="px-4 py-3">Recorded</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.conditionID}>
                    <td className="px-4 py-2.5">
                      <Link to={`/reservations/${r.reservationID}`} className="font-mono text-xs text-blue-600 hover:underline">
                        #{r.reservationID}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={r.stage === 'Pickup' ? 'Active' : 'Completed'} />
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <div className="font-medium text-slate-900">
                        {r.brandName} {r.modelName} <span className="font-mono text-slate-500">({r.plate})</span>
                      </div>
                      {r.clientName && <div className="text-slate-500">{r.clientName}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {r.mileage.toLocaleString()} km · {r.fuelPercent}%
                    </td>
                    <td className="px-4 py-2.5 text-xs">{r.isClean === 1 ? 'Yes' : 'No'}</td>
                    <td className="px-4 py-2.5 text-xs">{r.photoCount}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">
                      {new Date(r.recordedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleView(r.conditionID)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          disabled={printingId === r.conditionID}
                          onClick={() => handlePrint(r.conditionID)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print sheet
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setDetail(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Condition Report #{detail.report.conditionID} · {detail.report.stage}
                </h2>
                <p className="text-xs text-slate-500">
                  Reservation #{detail.report.reservationID} · {detail.report.brandName} {detail.report.modelName} ({detail.report.plate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-slate-500">Mileage</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  {detail.report.mileage.toLocaleString()} km
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-slate-500">Fuel Level</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">{detail.report.fuelPercent}%</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-slate-500">Cleanliness</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  {detail.report.isClean === 1 ? 'Clean' : 'Needs Cleaning'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="font-semibold text-slate-700">Existing Damage</div>
                <p className="mt-1 whitespace-pre-wrap text-slate-600">
                  {detail.report.existingDamage || 'None noted'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="font-semibold text-slate-700">Inspector Notes</div>
                <p className="mt-1 whitespace-pre-wrap text-slate-600">
                  {detail.report.notes || 'None'}
                </p>
              </div>
            </div>

            {detail.photos.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Attached Photos ({detail.photos.length})
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {detail.photos.map((ph) => (
                    <div key={ph.photoID} className="overflow-hidden rounded-lg border border-slate-200">
                      <img
                        src={ph.fileReference}
                        alt={ph.caption ?? 'Inspection photo'}
                        className="h-28 w-full object-cover"
                      />
                      {ph.caption && <div className="px-2 py-1 text-[11px] text-slate-600">{ph.caption}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => printConditionReportDocument(detail)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-3.5 w-3.5" />
                Print inspection sheet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
