import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Car,
  CheckCircle2,
  CreditCard,
  Plus,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useToast } from '../../components/ui/ToastContext';
import { ExportMenu } from '../../components/ui/ExportMenu';
import { ROUTES } from '../../config/constants';
import { apiRequest, ApiError } from '../../lib/apiClient';
import { useAuth } from '../auth/AuthContext';
import { approveDateChange, confirmReservation, rejectDateChange } from '../reservations/reservationsApi';
import {
  dashboardApi,
  type BrandRevenueRow,
  type DashboardOverviewResponse,
} from './dashboardApi';

interface HealthStatus {
  status: string;
  database: { ok: boolean; latencyMs?: number };
}

function isoDateOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const { showSuccess, showError } = useToast();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [revFrom, setRevFrom] = useState(() => isoDateOffset(-30));
  const [revTo, setRevTo] = useState(() => isoDateOffset(0));
  const [revRows, setRevRows] = useState<BrandRevenueRow[]>([]);
  const [revLoading, setRevLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, ov] = await Promise.all([
        apiRequest<HealthStatus>('/health').catch(() => ({ status: 'offline', database: { ok: false } })),
        dashboardApi.getOverview(),
      ]);
      setHealth(h);
      setOverview(ov);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRevenue = useCallback(async () => {
    setRevLoading(true);
    try {
      const res = await dashboardApi.getRevenueReport(revFrom, revTo);
      setRevRows(res.data);
    } catch {
      setRevRows([]);
    } finally {
      setRevLoading(false);
    }
  }, [revFrom, revTo]);

  useEffect(() => {
    loadAll();
    loadRevenue();
  }, [loadAll, loadRevenue]);

  return (
    <div className="space-y-6">
      {/* Header & POS Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">POS Command Center</h1>
          <p className="text-sm text-slate-500">
            Signed in as {user?.username} · {user?.branchName ?? 'Head Office (All Branches)'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              health?.database.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            {health?.database.ok ? `DB Connected (${health.database.latencyMs ?? 0} ms)` : 'Checking DB...'}
          </span>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {hasPermission('MANAGE_RESERVATIONS') && (
            <Link
              to={ROUTES.RESERVATION_NEW}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Walk-In Rental
            </Link>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Available Now</span>
            <Car className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{overview?.availableCars.length ?? '—'}</div>
          <div className="mt-0.5 text-xs text-slate-500">Ready to rent</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Today Pick-ups</span>
            <CalendarClock className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{overview?.todaysPickups.length ?? '—'}</div>
          <div className="mt-0.5 text-xs text-slate-500">Scheduled today</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Today Returns</span>
            <CalendarClock className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{overview?.todaysReturns.length ?? '—'}</div>
          <div className="mt-0.5 text-xs text-slate-500">Due back today</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Overdue</span>
            <AlertTriangle className="h-4 w-4 text-red-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-red-700">{overview?.overdueRentals.length ?? '—'}</div>
          <div className="mt-0.5 text-xs text-slate-500">Active past due</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Open Balances</span>
            <CreditCard className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{overview?.openBalances.length ?? '—'}</div>
          <div className="mt-0.5 text-xs text-slate-500">Balance &gt; 0 EUR</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Compliance</span>
            <ShieldAlert className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{overview?.complianceAlerts.length ?? '—'}</div>
          <div className="mt-0.5 text-xs text-slate-500">Papers / service</div>
        </div>
      </div>

      {/* Today's Counter Queue */}
      {Boolean(overview?.pendingConfirmations?.length) && (
        <div className="rounded-xl border border-amber-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Awaiting Admin Confirmation</h2>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {overview!.pendingConfirmations!.length}
              </span>
            </div>
            <Link
              to={`${ROUTES.RESERVATIONS}?confirmed=false`}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              View all unconfirmed
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {overview!.pendingConfirmations!.slice(0, 6).map((r) => (
              <div key={r.reservationID} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <Link to={`/reservations/${r.reservationID}`} className="min-w-0 hover:underline">
                  <div className="font-medium text-slate-900">
                    #{r.reservationID} · {r.clientName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.brandName} {r.modelName} ({r.plate}) · {r.branchName} · {r.startDate}
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  {user?.roleName === 'Admin' && (
                    <button
                      type="button"
                      onClick={() =>
                        confirmReservation(r.reservationID)
                          .then(() => {
                            showSuccess(`Reservation #${r.reservationID} confirmed`);
                            loadAll();
                          })
                          .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed to confirm'))
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm
                    </button>
                  )}
                  <Link
                    to={`/reservations/${r.reservationID}`}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Review
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {Boolean(overview?.dateChangeRequests?.length) && (
        <div className="rounded-xl border border-blue-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Client Date Change Requests</h2>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
                {overview!.dateChangeRequests!.length}
              </span>
            </div>
            <Link
              to={`${ROUTES.RESERVATIONS}?dateChangePending=true`}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              View all requests
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {overview!.dateChangeRequests!.slice(0, 6).map((d) => (
              <div key={d.reservationID} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <Link to={`/reservations/${d.reservationID}`} className="min-w-0 hover:underline">
                  <div className="font-medium text-slate-900">
                    #{d.reservationID} · {d.clientName} ({d.brandName} {d.modelName} · {d.plate})
                  </div>
                  <div className="text-xs text-slate-500">
                    Requested: {d.requestedStartDate} → {d.requestedEndDate}
                    {d.dateChangeReason ? ` · "${d.dateChangeReason}"` : ''}
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  {user?.roleName === 'Admin' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          approveDateChange(d.reservationID)
                            .then(() => {
                              showSuccess(`Date change approved for #${d.reservationID}`);
                              loadAll();
                            })
                            .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed to approve'))
                        }
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          rejectDateChange(d.reservationID)
                            .then(() => {
                              showSuccess(`Date change declined for #${d.reservationID}`);
                              loadAll();
                            })
                            .catch((err) => showError(err instanceof ApiError ? err.message : 'Failed to decline'))
                        }
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Decline
                      </button>
                    </>
                  )}
                  <Link
                    to={`/reservations/${d.reservationID}`}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Review
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Today&apos;s Pick-ups</h2>
            <Link to={ROUTES.RESERVATIONS} className="text-xs font-medium text-blue-600 hover:underline">
              All reservations
            </Link>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : !overview?.todaysPickups.length ? (
            <p className="text-sm text-slate-500">No pick-ups scheduled for today.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {overview.todaysPickups.map((r) => (
                <Link
                  key={r.reservationID}
                  to={`/reservations/${r.reservationID}`}
                  className="flex items-center justify-between py-2.5 text-sm hover:bg-slate-50 rounded-lg px-2 -mx-2"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      #{r.reservationID} · {r.clientName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {r.brandName} {r.modelName} ({r.plate}) · {r.branchName}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                      {r.status}
                    </span>
                    <div className="mt-0.5 text-[11px] text-slate-400">{r.startDate?.slice(11, 16)}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Today&apos;s Returns</h2>
            <Link to={ROUTES.RESERVATIONS} className="text-xs font-medium text-blue-600 hover:underline">
              All reservations
            </Link>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : !overview?.todaysReturns.length ? (
            <p className="text-sm text-slate-500">No returns due today.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {overview.todaysReturns.map((r) => (
                <Link
                  key={r.reservationID}
                  to={`/reservations/${r.reservationID}`}
                  className="flex items-center justify-between py-2.5 text-sm hover:bg-slate-50 rounded-lg px-2 -mx-2"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      #{r.reservationID} · {r.clientName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {r.brandName} {r.modelName} ({r.plate}) · {r.branchName}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                      Due {r.endDate?.slice(11, 16)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Overdue & Open Balances + Pending Refunds & Compliance */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Overdue Rentals &amp; Open Balances</h2>
          {overview?.overdueRentals.length ? (
            <div className="space-y-2">
              {overview.overdueRentals.slice(0, 5).map((o) => (
                <Link
                  key={o.reservationID}
                  to={`/reservations/${o.reservationID}`}
                  className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-xs hover:bg-red-50"
                >
                  <span className="font-medium text-red-900">
                    #{o.reservationID} · {o.clientName} {o.clientSurname} ({o.carPlate})
                  </span>
                  <span className="font-semibold text-red-700">{o.hoursOverdue}h overdue</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No overdue rentals.</p>
          )}

          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Open Balances</h3>
            {overview?.openBalances.length ? (
              <div className="divide-y divide-slate-100">
                {overview.openBalances.slice(0, 6).map((b) => (
                  <Link
                    key={b.reservationID}
                    to={`/reservations/${b.reservationID}`}
                    className="flex items-center justify-between py-2 text-xs hover:bg-slate-50"
                  >
                    <span className="text-slate-700">
                      #{b.reservationID} · {b.clientName} ({b.status})
                    </span>
                    <span className="font-semibold text-amber-700">{b.balance} EUR due</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">All reservations settled.</p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Pending Refunds &amp; Fleet Compliance</h2>
            <Link to={ROUTES.PAYMENTS} className="text-xs font-medium text-blue-600 hover:underline">
              Refunds
            </Link>
          </div>

          {overview?.pendingRefunds.length ? (
            <div className="space-y-2">
              {overview.pendingRefunds.slice(0, 5).map((rf) => (
                <Link
                  key={rf.reservationID}
                  to={`/reservations/${rf.reservationID}`}
                  className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs hover:bg-amber-50"
                >
                  <span className="font-medium text-amber-900">
                    #{rf.reservationID} · {rf.clientName}
                  </span>
                  <span className="font-semibold text-amber-800">
                    Refund {rf.overpaymentToRefund} / Dep {rf.depositHeld} EUR
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No pending refunds.</p>
          )}

          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Vehicle Compliance Alerts</h3>
            {overview?.complianceAlerts.length ? (
              <div className="divide-y divide-slate-100">
                {overview.complianceAlerts.slice(0, 6).map((c) => (
                  <Link
                    key={c.carID}
                    to={`/cars/${c.carID}`}
                    className="flex items-center justify-between gap-2 py-2 text-xs hover:bg-slate-50"
                  >
                    <span className="font-mono font-medium text-slate-900">{c.plate}</span>
                    <span className="truncate text-orange-700">{c.issues}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">All vehicles compliant.</p>
            )}
          </div>
        </div>
      </div>

      {/* Revenue Report + Top Brands */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Revenue Report (Completed Rentals)</h2>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={revFrom}
                onChange={(e) => setRevFrom(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1"
              />
              <span>to</span>
              <input
                type="date"
                value={revTo}
                onChange={(e) => setRevTo(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1"
              />
              <button
                type="button"
                onClick={loadRevenue}
                className="rounded-lg bg-slate-900 px-2.5 py-1 font-medium text-white hover:bg-slate-800"
              >
                Run
              </button>
              <ExportMenu
                filename={`revenue-report-${revFrom}-to-${revTo}.csv`}
                title={`Revenue Report (${revFrom} to ${revTo})`}
                rows={revRows}
                columns={[
                  { header: 'Brand', value: (r) => r.brandName },
                  { header: 'Rentals', value: (r) => r.totalReservations },
                  { header: 'Rental Revenue (EUR)', value: (r) => r.totalRevenue },
                  { header: 'Extra Charges (EUR)', value: (r) => r.extraCharges },
                ]}
              />
            </div>
          </div>

          {revLoading ? (
            <p className="text-xs text-slate-500">Running revenue report...</p>
          ) : revRows.length === 0 ? (
            <p className="text-xs text-slate-500">No completed rentals in this date range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2">Brand</th>
                    <th className="py-2 text-right">Rentals</th>
                    <th className="py-2 text-right">Rental Revenue</th>
                    <th className="py-2 text-right">Extra Charges</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {revRows.map((r) => (
                    <tr key={r.brandName}>
                      <td className="py-2 font-medium text-slate-900">{r.brandName}</td>
                      <td className="py-2 text-right text-slate-600">{r.totalReservations}</td>
                      <td className="py-2 text-right font-semibold text-slate-900">{r.totalRevenue} EUR</td>
                      <td className="py-2 text-right text-slate-600">{r.extraCharges} EUR</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Top Brands (All-Time)</h2>
            <ExportMenu
              filename="top-brands-revenue.csv"
              title="Top Brands Revenue"
              rows={overview?.topBrands ?? []}
              columns={[
                { header: 'Brand', value: (b) => b.brandName },
                { header: 'Total Rentals', value: (b) => b.totalReservations },
                { header: 'Total Revenue (EUR)', value: (b) => b.totalRevenue },
                { header: 'Extra Charges (EUR)', value: (b) => b.extraCharges },
              ]}
            />
          </div>
          {!overview?.topBrands.length ? (
            <p className="text-xs text-slate-500">No completed brand revenue yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {overview.topBrands.map((b) => (
                <div key={b.brandName} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{b.brandName}</div>
                    <div className="text-slate-500">{b.totalReservations} rentals</div>
                  </div>
                  <div className="text-right font-semibold text-slate-900">{b.totalRevenue} EUR</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Available Cars Now */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Available Cars Now</h2>
          <Link to={ROUTES.CARS_MANAGE} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
            Manage fleet <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {!overview?.availableCars.length ? (
          <p className="text-xs text-slate-500">No cars currently available.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {overview.availableCars.slice(0, 8).map((c) => (
              <Link
                key={c.carID}
                to={`/cars/${c.carID}`}
                className="flex items-center gap-3 rounded-lg border border-slate-200 p-2.5 hover:border-blue-300 hover:bg-slate-50"
              >
                {c.thumbnail ? (
                  <img src={c.thumbnail} alt={c.modelName} className="h-12 w-16 rounded object-cover shrink-0" />
                ) : (
                  <div className="flex h-12 w-16 items-center justify-center rounded bg-slate-100 text-slate-400 shrink-0">
                    <Car className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900">
                    {c.brandName} {c.modelName}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">{c.plate}</div>
                  <div className="text-[11px] font-medium text-blue-700">
                    {c.dailyRate ? `${c.dailyRate} EUR/day` : 'No rate'}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
