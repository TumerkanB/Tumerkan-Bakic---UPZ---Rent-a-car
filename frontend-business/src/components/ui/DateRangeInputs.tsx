interface DateRangeInputsProps {
  fromDate: string;
  toDate: string;
  onChange: (fromDate: string, toDate: string) => void;
}

function getMonthRange(monthOffset: number): [string, string] {
  const now = new Date();
  const start = new Date(Date.UTC(now.getFullYear(), now.getMonth() + monthOffset, 1));
  const end = new Date(Date.UTC(now.getFullYear(), now.getMonth() + monthOffset + 1, 0));
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}

export function DateRangeInputs({ fromDate, toDate, onChange }: DateRangeInputsProps) {
  const [thisStart, thisEnd] = getMonthRange(0);
  const [lastStart, lastEnd] = getMonthRange(-1);
  const hasAny = Boolean(fromDate || toDate);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
        <span className="text-slate-500">From</span>
        <input
          type="date"
          aria-label="From date"
          value={fromDate}
          onChange={(e) => onChange(e.target.value, toDate)}
          className="bg-transparent text-xs text-slate-800 focus:outline-none"
        />
      </div>
      <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
        <span className="text-slate-500">To</span>
        <input
          type="date"
          aria-label="To date"
          value={toDate}
          onChange={(e) => onChange(fromDate, e.target.value)}
          className="bg-transparent text-xs text-slate-800 focus:outline-none"
        />
      </div>
      <button
        type="button"
        onClick={() => onChange(thisStart, thisEnd)}
        className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
          fromDate === thisStart && toDate === thisEnd
            ? 'border-blue-600 bg-blue-50 text-blue-700'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        This month
      </button>
      <button
        type="button"
        onClick={() => onChange(lastStart, lastEnd)}
        className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
          fromDate === lastStart && toDate === lastEnd
            ? 'border-blue-600 bg-blue-50 text-blue-700'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        Last month
      </button>
      {hasAny && (
        <button
          type="button"
          onClick={() => onChange('', '')}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          Clear dates
        </button>
      )}
    </div>
  );
}
