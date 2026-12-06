import {
  AlertTriangle,
  Calendar,
  Car,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ROUTES } from '../../config/constants';
import { ApiError } from '../../lib/apiClient';
import { exportToCsv } from '../../lib/exportUtils';
import { useAuth } from '../auth/AuthContext';
import {
  fetchBranches,
  fetchCategories,
  fetchFleetCalendar,
  type BranchItem,
  type CategoryItem,
  type FleetCalendarCar,
  type FleetCalendarMaintenance,
  type FleetCalendarReservation,
  type FleetCalendarResponse,
} from './fleetApi';

function addIsoDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function parseSqlTimestampMs(mysqlDt: string): number {
  const iso = mysqlDt.trim().replace(' ', 'T');
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? Date.now() : ms;
}

interface PositionedBar {
  res: FleetCalendarReservation;
  lane: number;
  leftPct: number;
  widthPct: number;
  overlaps: boolean;
}

function layoutCarBars(
  items: FleetCalendarReservation[],
  windowStartMs: number,
  windowEndMs: number,
): { bars: PositionedBar[]; laneCount: number; hasOverlap: boolean } {
  const totalMs = Math.max(1, windowEndMs - windowStartMs);
  const sorted = [...items].sort(
    (a, b) => parseSqlTimestampMs(a.startDate) - parseSqlTimestampMs(b.startDate),
  );

  const laneEndTimes: number[] = [];
  const raw: Array<{ res: FleetCalendarReservation; startMs: number; endMs: number; lane: number }> = [];

  for (const res of sorted) {
    const startMs = parseSqlTimestampMs(res.startDate);
    const endMs = Math.max(startMs + 3_600_000, parseSqlTimestampMs(res.returnedAt ?? res.endDate));
    let assignedLane = laneEndTimes.findIndex((lastEnd) => lastEnd <= startMs);
    if (assignedLane === -1) {
      assignedLane = laneEndTimes.length;
      laneEndTimes.push(endMs);
    } else {
      laneEndTimes[assignedLane] = endMs;
    }
    raw.push({ res, startMs, endMs, lane: assignedLane });
  }

  let hasOverlap = false;
  const activeItems = raw.filter((item) => item.res.status !== 'Cancelled');
  const overlapIds = new Set<number>();
  for (let i = 0; i < activeItems.length; i++) {
    for (let j = i + 1; j < activeItems.length; j++) {
      const a = activeItems[i]!;
      const b = activeItems[j]!;
      if (a.startMs < b.endMs && b.startMs < a.endMs) {
        hasOverlap = true;
        overlapIds.add(a.res.reservationID);
        overlapIds.add(b.res.reservationID);
      }
    }
  }

  const bars: PositionedBar[] = raw.map(({ res, startMs, endMs, lane }) => {
    const clippedStart = Math.max(windowStartMs, startMs);
    const clippedEnd = Math.min(windowEndMs, endMs);
    const leftPct = Math.max(0, Math.min(99, ((clippedStart - windowStartMs) / totalMs) * 100));
    const rawWidthPct = ((clippedEnd - clippedStart) / totalMs) * 100;
    const widthPct = Math.max(2.2, Math.min(100 - leftPct, rawWidthPct));

    return {
      res,
      lane,
      leftPct,
      widthPct,
      overlaps: overlapIds.has(res.reservationID),
    };
  });

  return { bars, laneCount: Math.max(1, laneEndTimes.length), hasOverlap };
}

function barClasses(r: FleetCalendarReservation): string {
  if (r.status === 'Cancelled') {
    return 'border-slate-300 bg-slate-200 text-slate-600 line-through';
  }
  if (r.isOverdue) {
    return 'border-rose-700 bg-rose-600 text-white hover:bg-rose-700';
  }
  if (r.status === 'Active') {
    return 'border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700';
  }
  if (r.status === 'Pending') {
    return r.confirmedAt
      ? 'border-blue-700 bg-blue-600 text-white hover:bg-blue-700'
      : 'border-amber-600 bg-amber-500 text-white hover:bg-amber-600';
  }
  return 'border-slate-600 bg-slate-500 text-white hover:bg-slate-600';
}

function formatDayHeader(iso: string): { weekday: string; dayNum: string; monthShort: string; isWeekend: boolean } {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay();
  return {
    weekday: dt.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }),
    dayNum: String(d).padStart(2, '0'),
    monthShort: dt.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }),
    isWeekend: dow === 0 || dow === 6,
  };
}

export function FleetCalendarPage() {
  const { user, hasPermission } = useAuth();
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [fromDate, setFromDate] = useState(todayIso);
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [branchID, setBranchID] = useState('');
  const [categoryID, setCategoryID] = useState('');
  const [status, setStatus] = useState<'All' | 'Available' | 'Maintenance' | 'Inactive'>('All');
  const [search, setSearch] = useState('');
  const [includeCancelled, setIncludeCancelled] = useState(false);

  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [data, setData] = useState<FleetCalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBooking, setSelectedBooking] = useState<{
    res: FleetCalendarReservation;
    car: FleetCalendarCar;
  } | null>(null);

  useEffect(() => {
    Promise.all([fetchBranches(), fetchCategories()])
      .then(([br, cat]) => {
        setBranches(br.items.filter((b) => b.isActive === 1));
        setCategories(cat.items);
      })
      .catch(() => undefined);
  }, []);

  const loadCalendar = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchFleetCalendar({
      fromDate,
      days,
      branchID: branchID ? Number(branchID) : undefined,
      categoryID: categoryID ? Number(categoryID) : undefined,
      status,
      search: search.trim() || undefined,
      includeCancelled,
    })
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load fleet calendar'))
      .finally(() => setLoading(false));
  }, [fromDate, days, branchID, categoryID, status, search, includeCancelled]);

  useEffect(() => {
    const timer = window.setTimeout(loadCalendar, 150);
    return () => window.clearTimeout(timer);
  }, [loadCalendar]);

  const dayColumns = useMemo(
    () => Array.from({ length: days }, (_, idx) => addIsoDays(fromDate, idx)),
    [fromDate, days],
  );

  const windowStartMs = useMemo(() => new Date(`${fromDate}T00:00:00`).getTime(), [fromDate]);
  const windowEndMs = useMemo(() => {
    const lastIso = addIsoDays(fromDate, days - 1);
    return new Date(`${lastIso}T23:59:59`).getTime();
  }, [fromDate, days]);

  const reservationsByCar = useMemo(() => {
    const map = new Map<number, FleetCalendarReservation[]>();
    for (const r of data?.reservations ?? []) {
      const list = map.get(r.carID) ?? [];
      list.push(r);
      map.set(r.carID, list);
    }
    return map;
  }, [data?.reservations]);

  const maintenanceByCar = useMemo(() => {
    const map = new Map<number, FleetCalendarMaintenance[]>();
    for (const m of data?.maintenance ?? []) {
      const list = map.get(m.carID) ?? [];
      list.push(m);
      map.set(m.carID, list);
    }
    return map;
  }, [data?.maintenance]);

  function exportTimelineCsv() {
    if (!data) return;
    exportToCsv(
      `fleet-calendar-${data.window.fromDate}-to-${data.window.toDate}.csv`,
      [
        'Plate',
        'Vehicle',
        'Branch',
        'Category',
        'Status',
        'Daily Rate EUR',
        'Bookings in Window',
        'Maintenance Events',
        'Compliance Alerts',
      ],
      data.cars.map((car) => [
        car.plate,
        `${car.brandName} ${car.modelName}`,
        car.branchName,
        car.categoryName,
        car.status,
        car.dailyRate !== null ? Number(car.dailyRate).toFixed(2) : '',
        (reservationsByCar.get(car.carID) ?? []).length,
        (maintenanceByCar.get(car.carID) ?? []).length,
        car.issues ?? '',
      ]),
    );
  }

  const minDayWidth = days === 7 ? 112 : days === 14 ? 72 : 44;
  const gridMinWidthPx = 260 + days * minDayWidth;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Fleet Availability Calendar</h1>
          <p className="text-sm text-slate-500">
            Visual vehicle-by-date dispatch timeline across reservations, turnaround gaps, and maintenance windows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!data || data.cars.length === 0}
            onClick={exportTimelineCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          {hasPermission('MANAGE_RESERVATIONS') && (
            <Link
              to={ROUTES.RESERVATION_NEW}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              New reservation
            </Link>
          )}
        </div>
      </div>

      {/* Summary KPIs */}
      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Fleet shown</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{data.summary.totalVehicles}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Available</div>
            <div className="mt-1 text-xl font-bold text-emerald-700">{data.summary.availableNow}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">In maintenance</div>
            <div className="mt-1 text-xl font-bold text-amber-700">{data.summary.inMaintenanceNow}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Active rentals</div>
            <div className="mt-1 text-xl font-bold text-blue-700">{data.summary.activeBookings}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Awaiting confirm</div>
            <div className="mt-1 text-xl font-bold text-amber-600">{data.summary.unconfirmedBookings}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Window occupancy</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{data.summary.occupancyPercent}%</div>
          </div>
        </div>
      )}

      {/* Controls Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white">
              <button
                type="button"
                onClick={() => setFromDate((d) => addIsoDays(d, -Math.floor(days / 2)))}
                title="Previous dates"
                className="border-r border-slate-300 px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setFromDate(todayIso)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setFromDate((d) => addIsoDays(d, Math.floor(days / 2)))}
                title="Next dates"
                className="border-l border-slate-300 px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                aria-label="Timeline start date"
                value={fromDate}
                onChange={(e) => {
                  if (e.target.value) setFromDate(e.target.value);
                }}
                className="text-xs font-medium text-slate-700 focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-medium">
              {([7, 14, 30] as const).map((span) => (
                <button
                  key={span}
                  type="button"
                  onClick={() => setDays(span)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    days === span
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {span}d
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadCalendar}
              title="Refresh timeline"
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
              Active
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
              Overdue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
              Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
              Pending Confirm
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-500" />
              Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Wrench className="h-3 w-3 text-amber-700" />
              Service
            </span>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Plate, brand or model..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          {!user?.branchID && (
            <select
              value={branchID}
              onChange={(e) => setBranchID(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.branchID} value={b.branchID}>
                  {b.branchName} ({b.cityName})
                </option>
              ))}
            </select>
          )}

          <select
            value={categoryID}
            onChange={(e) => setCategoryID(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.categoryID} value={c.categoryID}>
                {c.categoryName}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All operational cars</option>
            <option value="Available">Available only</option>
            <option value="Maintenance">Maintenance only</option>
            <option value="Inactive">Inactive only</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeCancelled}
              onChange={(e) => setIncludeCancelled(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
            />
            Show cancelled bookings
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Timeline Gantt Grid */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div style={{ minWidth: `${gridMinWidthPx}px` }}>
          {/* Calendar Header */}
          <div className="flex border-b border-slate-200 bg-slate-50/90">
            <div className="sticky left-0 z-20 flex w-[260px] shrink-0 items-center justify-between border-r border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Vehicle ({data?.cars.length ?? 0})</span>
              <span>Rate</span>
            </div>

            <div
              className="grid flex-1"
              style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}
            >
              {dayColumns.map((dayIso) => {
                const { weekday, dayNum, monthShort, isWeekend } = formatDayHeader(dayIso);
                const isToday = dayIso === todayIso;
                return (
                  <div
                    key={dayIso}
                    className={`border-r border-slate-200/80 px-1 py-2 text-center last:border-r-0 ${
                      isToday ? 'bg-blue-50/90' : isWeekend ? 'bg-slate-100/70' : ''
                    }`}
                  >
                    <div className={`text-[10px] font-medium ${isToday ? 'text-blue-700' : 'text-slate-500'}`}>
                      {weekday}
                    </div>
                    <div className={`text-xs font-semibold ${isToday ? 'text-blue-700' : 'text-slate-800'}`}>
                      {dayNum}
                    </div>
                    <div className="text-[10px] text-slate-400">{monthShort}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rows */}
          {loading && !data ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading fleet timeline...</div>
          ) : (data?.cars.length ?? 0) === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <Car className="h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-700">No vehicles match the selected filters</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {data!.cars.map((car) => {
                const carRes = reservationsByCar.get(car.carID) ?? [];
                const carMaint = maintenanceByCar.get(car.carID) ?? [];
                const { bars, laneCount, hasOverlap } = layoutCarBars(carRes, windowStartMs, windowEndMs);
                const rowHeightPx = Math.max(58, laneCount * 30 + 22);

                return (
                  <div
                    key={car.carID}
                    className={`flex transition hover:bg-slate-50/40 ${
                      car.status === 'Maintenance' ? 'bg-amber-50/25' : ''
                    }`}
                  >
                    {/* Sticky Left Vehicle Label */}
                    <div className="sticky left-0 z-10 flex w-[260px] shrink-0 flex-col justify-center gap-1 border-r border-slate-200 bg-white px-3.5 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to={`/cars/${car.carID}`}
                            className="block truncate text-xs font-semibold text-slate-900 hover:text-blue-600"
                          >
                            {car.brandName} {car.modelName}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="font-mono font-medium text-slate-700">{car.plate}</span>
                            <span>·</span>
                            <span className="truncate">{car.branchName}</span>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div className="text-xs font-semibold text-slate-800">
                            {car.dailyRate !== null ? `€${Number(car.dailyRate).toFixed(0)}` : '—'}
                          </div>
                          <div className="text-[10px] text-slate-400">{car.categoryName}</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={car.status} />
                        {hasOverlap && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            Overlap
                          </span>
                        )}
                        {car.issues && (
                          <span
                            title={car.issues}
                            className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Compliance
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right Day Track */}
                    <div className="relative flex-1" style={{ minHeight: `${rowHeightPx}px` }}>
                      {/* Background Day Columns + Click-to-Book / Maintenance Markers */}
                      <div
                        className="absolute inset-0 grid"
                        style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}
                      >
                        {dayColumns.map((dayIso) => {
                          const { isWeekend } = formatDayHeader(dayIso);
                          const isToday = dayIso === todayIso;
                          const dayMaint = carMaint.filter(
                            (m) => m.serviceDate === dayIso || m.nextDueDate === dayIso,
                          );
                          const canQuickBook =
                            car.status === 'Available' && hasPermission('MANAGE_RESERVATIONS');
                          const quickBookUrl = `${ROUTES.RESERVATION_NEW}?branchID=${car.branchID}&startDate=${dayIso}T09:00&endDate=${addIsoDays(dayIso, 2)}T09:00`;

                          return (
                            <div
                              key={dayIso}
                              className={`group relative border-r border-slate-100 last:border-r-0 ${
                                isToday
                                  ? 'bg-blue-50/40'
                                  : isWeekend
                                    ? 'bg-slate-50/60'
                                    : ''
                              }`}
                            >
                              {dayMaint.map((m) => (
                                <Link
                                  key={`${m.maintenanceID}-${m.serviceDate}-${m.nextDueDate}`}
                                  to={`/cars/${car.carID}`}
                                  title={`${m.serviceType} (${m.serviceDate === dayIso ? 'Logged' : 'Due'}): ${m.description ?? m.performedBy ?? ''}`}
                                  className={`absolute right-1 bottom-1 z-20 inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium ${
                                    m.serviceDate === dayIso
                                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                      : 'bg-orange-50 text-orange-800 border border-dashed border-orange-300'
                                  }`}
                                >
                                  <Wrench className="h-2.5 w-2.5" />
                                  {days <= 14 ? m.serviceType : ''}
                                </Link>
                              ))}

                              {canQuickBook && (
                                <Link
                                  to={quickBookUrl}
                                  title={`Book starting ${dayIso}`}
                                  className="absolute inset-x-1 top-1 hidden items-center justify-center rounded border border-dashed border-blue-300 bg-blue-50/80 py-0.5 text-[10px] font-medium text-blue-700 group-hover:flex"
                                >
                                  + Book
                                </Link>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Reservation Bars */}
                      {bars.map(({ res, lane, leftPct, widthPct, overlaps }) => {
                        const topPx = 8 + lane * 30;
                        const label = `#${res.reservationID} ${res.clientName}`;
                        return (
                          <button
                            key={res.reservationID}
                            type="button"
                            onClick={() => setSelectedBooking({ res, car })}
                            title={`${label} (${res.status}) · ${res.startDate.slice(0, 16)} → ${res.endDate.slice(0, 16)}`}
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              top: `${topPx}px`,
                            }}
                            className={`absolute z-10 flex h-6 items-center gap-1 overflow-hidden rounded-md border px-2 text-left text-[11px] font-medium shadow-2xs transition ${barClasses(
                              res,
                            )} ${overlaps ? 'ring-2 ring-rose-400 ring-offset-1' : ''}`}
                          >
                            <span className="truncate">{label}</span>
                            {res.dateChangeStatus === 'Pending' && (
                              <span className="shrink-0 rounded bg-white/25 px-1 text-[9px] uppercase">
                                Date Req
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Selected Booking Quick Drawer/Modal */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setSelectedBooking(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-500">
                    #{selectedBooking.res.reservationID}
                  </span>
                  <StatusBadge status={selectedBooking.res.status} />
                  {selectedBooking.res.status === 'Pending' && !selectedBooking.res.confirmedAt && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      Unconfirmed
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-base font-semibold text-slate-900">
                  {selectedBooking.car.brandName} {selectedBooking.car.modelName} ({selectedBooking.car.plate})
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Client</dt>
                <dd className="font-medium text-slate-900 text-right">
                  {selectedBooking.res.clientName}
                  {selectedBooking.res.clientPhone ? ` · ${selectedBooking.res.clientPhone}` : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Pick-up branch</dt>
                <dd className="font-medium text-slate-900 text-right">{selectedBooking.res.pickupBranch}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Drop-off location</dt>
                <dd className="font-medium text-slate-900 text-right">{selectedBooking.res.dropoffPlace}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Pick-up</dt>
                <dd className="font-mono text-slate-800">{selectedBooking.res.startDate.slice(0, 16)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Return</dt>
                <dd className="font-mono text-slate-800">{selectedBooking.res.endDate.slice(0, 16)}</dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <Link
                to={`/cars/${selectedBooking.car.carID}`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                View vehicle
              </Link>
              {hasPermission('MANAGE_RESERVATIONS') && (
                <Link
                  to={`/reservations/${selectedBooking.res.reservationID}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Open reservation
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
