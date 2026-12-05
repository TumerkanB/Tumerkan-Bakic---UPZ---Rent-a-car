import { Calendar, Car, Search, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { dashboardApi, type GlobalSearchResponse } from '../../features/dashboard/dashboardApi';

export function GlobalSearchBar() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResponse | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      dashboardApi
        .globalSearch(trimmed)
        .then((res) => {
          setResults(res);
          setOpen(true);
        })
        .catch(() => setResults(null));
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  function go(path: string) {
    setOpen(false);
    setQuery('');
    navigate(path);
  }

  const hasAny =
    Boolean(results?.reservations.length) ||
    Boolean(results?.cars.length) ||
    Boolean(results?.clients.length);

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => {
            if (results) setOpen(true);
          }}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search reservation #, plate, or client... (Ctrl+K)"
          className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
        />
      </div>

      {open && results && (
        <div className="absolute right-0 left-0 z-50 mt-1.5 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          {!hasAny ? (
            <div className="px-3 py-4 text-center text-xs text-slate-500">
              No matching reservations, vehicles, or clients.
            </div>
          ) : (
            <div className="space-y-2">
              {results.reservations.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Reservations
                  </div>
                  {results.reservations.map((r) => (
                    <button
                      key={r.reservationID}
                      type="button"
                      onClick={() => go(`/reservations/${r.reservationID}`)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-blue-50"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-900">
                        <Calendar className="h-3.5 w-3.5 text-blue-600" />
                        #{r.reservationID} · {r.clientName} ({r.plate})
                      </span>
                      <span className="text-[11px] text-slate-500">{r.status}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.cars.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Vehicles
                  </div>
                  {results.cars.map((c) => (
                    <button
                      key={c.carID}
                      type="button"
                      onClick={() => go(`/cars/${c.carID}`)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-blue-50"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-900">
                        <Car className="h-3.5 w-3.5 text-emerald-600" />
                        {c.plate} · {c.brandName} {c.modelName}
                      </span>
                      <span className="text-[11px] text-slate-500">{c.status}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.clients.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Clients
                  </div>
                  {results.clients.map((cl) => (
                    <button
                      key={cl.clientID}
                      type="button"
                      onClick={() => go(`/clients/${cl.clientID}`)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-blue-50"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-900">
                        <User className="h-3.5 w-3.5 text-indigo-600" />
                        {cl.name} {cl.surname}
                      </span>
                      <span className="truncate text-[11px] text-slate-500">{cl.email}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
