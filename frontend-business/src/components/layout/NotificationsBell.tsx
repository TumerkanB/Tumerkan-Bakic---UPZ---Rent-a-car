import { AlertTriangle, Bell, CalendarClock, FileCheck, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ROUTES } from '../../config/constants';
import { useAuth } from '../../features/auth/AuthContext';
import {
  dashboardApi,
  type StaffNotificationItem,
  type StaffNotificationsResponse,
} from '../../features/dashboard/dashboardApi';

const POLL_INTERVAL_MS = 20_000;

const SEVERITY_DOT: Record<StaffNotificationItem['severity'], string> = {
  danger: 'bg-red-500',
  warning: 'bg-amber-500',
  info: 'bg-blue-500',
  success: 'bg-emerald-500',
};

export function NotificationsBell() {
  const { isAdmin, hasPermission } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<StaffNotificationsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const canReservations = isAdmin || hasPermission('MANAGE_RESERVATIONS');
  const canClients = isAdmin || hasPermission('MANAGE_CLIENTS');

  const loadNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const res = await dashboardApi.getNotifications();
      setData(res);
    } catch {
      // Keep previous counts if a background poll fails transiently.
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadNotifications();
      }
    }, POLL_INTERVAL_MS);

    function handleFocus() {
      void loadNotifications();
    }
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadNotifications]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const total = data?.counts.total ?? 0;

  function handleNavigate(href: string) {
    setOpen(false);
    navigate(href);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications (${total} pending)`}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications(true);
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
      >
        <Bell className="h-4 w-4" />
        {total > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Action Alerts</h3>
              <p className="text-[11px] text-slate-500">
                {total === 0 ? 'All operational queues are clear' : `${total} pending item(s) across your queues`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadNotifications(true)}
              className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              title="Refresh notifications"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {data && (canReservations || canClients) && (
            <div className="grid grid-cols-3 gap-1.5 border-b border-slate-100 bg-slate-50 p-2.5 text-[11px]">
              {canReservations && (
                <button
                  type="button"
                  onClick={() => handleNavigate(`${ROUTES.RESERVATIONS}?confirmed=false`)}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1.5 text-left shadow-2xs hover:bg-amber-50"
                >
                  <CalendarClock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {data.counts.unconfirmedBookings + data.counts.pendingDateChanges}
                    </div>
                    <div className="truncate text-slate-500">Bookings</div>
                  </div>
                </button>
              )}
              {canClients && (
                <button
                  type="button"
                  onClick={() => handleNavigate(ROUTES.DOCUMENT_QUEUE)}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1.5 text-left shadow-2xs hover:bg-blue-50"
                >
                  <FileCheck className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{data.counts.pendingVerifications}</div>
                    <div className="truncate text-slate-500">Verifications</div>
                  </div>
                </button>
              )}
              {canReservations && (
                <button
                  type="button"
                  onClick={() => handleNavigate(ROUTES.RESERVATIONS)}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1.5 text-left shadow-2xs hover:bg-red-50"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{data.counts.overdueRentals}</div>
                    <div className="truncate text-slate-500">Overdue</div>
                  </div>
                </button>
              )}
            </div>
          )}

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {!data || data.items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                No pending confirmations, date-change requests, verifications, or overdue rentals.
              </div>
            ) : (
              data.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.href)}
                  className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-slate-50"
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[item.severity]}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                    <div className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.description}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
