import { useCallback, useEffect, useState } from 'react';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { useToast } from '../../components/ui/ToastContext';
import { ApiError } from '../../lib/apiClient';
import { fetchAllPaged } from '../../lib/exportUtils';
import { adminApi, type CarPriceAuditRow, type CategoryPriceAuditRow } from './adminApi';

export function AuditLogsPage() {
  const { showError } = useToast();
  const [tab, setTab] = useState<'cars' | 'categories'>('cars');
  const [carRows, setCarRows] = useState<CarPriceAuditRow[]>([]);
  const [catRows, setCatRows] = useState<CategoryPriceAuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'cars') {
        const res = await adminApi.listCarPriceAudit({ page, pageSize: 20, q: search });
        setCarRows(res.data);
        setTotal(res.pagination.total);
      } else {
        const res = await adminApi.listCategoryPriceAudit({ page, pageSize: 20, q: search });
        setCatRows(res.data);
        setTotal(res.pagination.total);
      }
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [tab, page, search, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const carCols: ColumnDef<CarPriceAuditRow>[] = [
    { key: 'changedAt', header: 'Changed At', render: (r) => r.changedAt, csvValue: (r) => r.changedAt },
    {
      key: 'car',
      header: 'Vehicle',
      render: (r) => `${r.licensePlate ?? `#${r.carID}`} (${r.brandName ?? ''} ${r.modelName ?? ''})`,
      csvValue: (r) => `${r.licensePlate ?? `#${r.carID}`} (${r.brandName ?? ''} ${r.modelName ?? ''})`,
    },
    { key: 'action', header: 'Action', render: (r) => r.actionType, csvValue: (r) => r.actionType },
    {
      key: 'old',
      header: 'Old Rate',
      render: (r) => (r.oldDailyRate ? `${r.oldDailyRate} EUR` : '—'),
      csvValue: (r) => r.oldDailyRate ?? '',
    },
    {
      key: 'new',
      header: 'New Rate',
      render: (r) => (r.newDailyRate ? `${r.newDailyRate} EUR` : '—'),
      csvValue: (r) => r.newDailyRate ?? '',
    },
    {
      key: 'user',
      header: 'Changed By',
      render: (r) => r.changedByUsername ?? r.changedBy,
      csvValue: (r) => r.changedByUsername ?? r.changedBy,
    },
  ];

  const catCols: ColumnDef<CategoryPriceAuditRow>[] = [
    { key: 'changedAt', header: 'Changed At', render: (r) => r.changedAt, csvValue: (r) => r.changedAt },
    {
      key: 'category',
      header: 'Category',
      render: (r) => r.categoryName ?? `#${r.categoryID}`,
      csvValue: (r) => r.categoryName ?? `#${r.categoryID}`,
    },
    { key: 'action', header: 'Action', render: (r) => r.actionType, csvValue: (r) => r.actionType },
    {
      key: 'old',
      header: 'Old Rate',
      render: (r) => (r.oldDailyRate ? `${r.oldDailyRate} EUR` : '—'),
      csvValue: (r) => r.oldDailyRate ?? '',
    },
    {
      key: 'new',
      header: 'New Rate',
      render: (r) => (r.newDailyRate ? `${r.newDailyRate} EUR` : '—'),
      csvValue: (r) => r.newDailyRate ?? '',
    },
    {
      key: 'user',
      header: 'Changed By',
      render: (r) => r.changedByUsername ?? r.changedBy,
      csvValue: (r) => r.changedByUsername ?? r.changedBy,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Price Audit Logs</h1>
        <p className="mt-1 text-sm text-slate-500">
          Read-only database trigger audit trail for vehicle and category price changes.
        </p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            setTab('cars');
            setPage(1);
          }}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${tab === 'cars' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'}`}
        >
          Car Price Audit
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('categories');
            setPage(1);
          }}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${tab === 'categories' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'}`}
        >
          Category Price Audit
        </button>
      </div>

      {tab === 'cars' ? (
        <DataTable
          columns={carCols}
          rows={carRows}
          rowKey={(r) => r.auditID}
          page={page}
          pageSize={20}
          total={total}
          loading={loading}
          search={search}
          searchPlaceholder="Search plate, model, or user..."
          exportFilename="car-price-audit.csv"
          exportTitle="Car Price Audit Log"
          onExportAll={() =>
            fetchAllPaged((p, ps) =>
              adminApi.listCarPriceAudit({ page: p, pageSize: ps, q: search }).then((res) => ({
                items: res.data,
                total: res.pagination.total,
              })),
            )
          }
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          onPageChange={setPage}
        />
      ) : (
        <DataTable
          columns={catCols}
          rows={catRows}
          rowKey={(r) => r.auditID}
          page={page}
          pageSize={20}
          total={total}
          loading={loading}
          search={search}
          searchPlaceholder="Search category or user..."
          exportFilename="category-price-audit.csv"
          exportTitle="Category Price Audit Log"
          onExportAll={() =>
            fetchAllPaged((p, ps) =>
              adminApi.listCategoryPriceAudit({ page: p, pageSize: ps, q: search }).then((res) => ({
                items: res.data,
                total: res.pagination.total,
              })),
            )
          }
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
