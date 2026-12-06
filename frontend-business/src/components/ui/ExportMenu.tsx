import { ChevronDown, Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  exportToCsv,
  exportToExcel,
  exportToJson,
  printTableReport,
  type CellValue,
} from '../../lib/exportUtils';

export interface ExportColumn<T> {
  header: string;
  value: (row: T) => CellValue;
}

interface ExportMenuProps<T> {
  filename: string;
  title?: string;
  columns: ExportColumn<T>[];
  rows: T[];
  totalCount?: number;
  onFetchAll?: () => Promise<T[]>;
  disabled?: boolean;
}

export function ExportMenu<T>({
  filename,
  title,
  columns,
  rows,
  totalCount,
  onFetchAll,
  disabled,
}: ExportMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const effectiveTotal = totalCount ?? rows.length;
  const hasMorePages = Boolean(onFetchAll && effectiveTotal > rows.length);
  const headers = columns.map((c) => c.header);
  const reportTitle = title ?? filename.replace(/\.csv$/i, '').replace(/[-_]/g, ' ').toUpperCase();

  function toMatrix(data: T[]): CellValue[][] {
    return data.map((row) => columns.map((col) => col.value(row)));
  }

  function toJsonObjects(data: T[]): Record<string, CellValue>[] {
    return data.map((row) => {
      const obj: Record<string, CellValue> = {};
      for (const col of columns) {
        obj[col.header] = col.value(row);
      }
      return obj;
    });
  }

  async function runExport(format: 'csv' | 'excel' | 'json' | 'print', fetchAll: boolean) {
    setOpen(false);
    setBusy(true);
    try {
      const targetRows = fetchAll && onFetchAll ? await onFetchAll() : rows;
      if (format === 'csv') {
        exportToCsv(filename, headers, toMatrix(targetRows));
      } else if (format === 'excel') {
        exportToExcel(filename, reportTitle, headers, toMatrix(targetRows));
      } else if (format === 'json') {
        exportToJson(filename, toJsonObjects(targetRows));
      } else {
        printTableReport(
          reportTitle,
          fetchAll ? `All filtered (${targetRows.length})` : `Showing ${targetRows.length} rows`,
          headers,
          toMatrix(targetRows),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const isDisabled = disabled || busy || (rows.length === 0 && effectiveTotal === 0);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{busy ? 'Exporting...' : 'Export'}</span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white py-1.5 text-xs shadow-lg">
          {hasMorePages && (
            <>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                All Filtered ({effectiveTotal})
              </div>
              <button
                type="button"
                onClick={() => runExport('csv', true)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-slate-400" />
                Export All CSV
              </button>
              <button
                type="button"
                onClick={() => runExport('excel', true)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Export All Excel (.xls)
              </button>
              <button
                type="button"
                onClick={() => runExport('json', true)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-slate-400" />
                Export All JSON
              </button>
              <button
                type="button"
                onClick={() => runExport('print', true)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5 text-slate-400" />
                Print All / PDF
              </button>
              <div className="my-1 border-t border-slate-100" />
            </>
          )}

          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {hasMorePages ? `Current Page (${rows.length})` : `Records (${rows.length})`}
          </div>
          <button
            type="button"
            onClick={() => runExport('csv', false)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-slate-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => runExport('excel', false)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Excel (.xls)
          </button>
          <button
            type="button"
            onClick={() => runExport('json', false)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => runExport('print', false)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5 text-slate-400" />
            Print / Save PDF
          </button>
        </div>
      )}
    </div>
  );
}
