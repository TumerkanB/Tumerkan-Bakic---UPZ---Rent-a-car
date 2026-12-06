export type CellValue = string | number | boolean | null | undefined;

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSpreadsheetCell(value: CellValue): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Mitigate CSV/Excel formula injection on non-numeric strings starting with =, +, -, @, tab, or CR
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str.trim())) {
    return `'${str}`;
  }
  return str;
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function stripExtension(filename: string): string {
  return filename.replace(/\.(csv|xlsx?|json)$/i, '');
}

export function exportToCsv(filename: string, headers: string[], rows: CellValue[][]): void {
  const base = stripExtension(filename);
  const headerLine = headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(',');
  const dataLines = rows.map((row) =>
    row
      .map((cell) => `"${sanitizeSpreadsheetCell(cell).replace(/"/g, '""')}"`)
      .join(','),
  );
  // Prepend UTF-8 BOM so Excel renders currency symbols and Unicode accents cleanly
  const csv = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
  downloadFile(`${base}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportToExcel(
  filename: string,
  sheetTitle: string,
  headers: string[],
  rows: CellValue[][],
): void {
  const base = stripExtension(filename);
  const thCells = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const bodyRows = rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(sanitizeSpreadsheetCell(cell))}</td>`).join('')}</tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
<meta charset="utf-8" />
<style>
  table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 12px; }
  th { background: #1e293b; color: #ffffff; font-weight: bold; padding: 6px 10px; border: 1px solid #cbd5e1; text-align: left; }
  td { padding: 5px 10px; border: 1px solid #cbd5e1; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
</style>
</head>
<body>
  <h3>${escapeHtml(sheetTitle)}</h3>
  <table><thead><tr>${thCells}</tr></thead><tbody>${bodyRows}</tbody></table>
</body>
</html>`;

  downloadFile(`${base}.xls`, '\uFEFF' + html, 'application/vnd.ms-excel;charset=utf-8;');
}

export function exportToJson(filename: string, data: unknown): void {
  const base = stripExtension(filename);
  downloadFile(`${base}.json`, JSON.stringify(data, null, 2), 'application/json;charset=utf-8;');
}

export async function fetchAllPaged<T>(
  fetchPage: (page: number, pageSize: number) => Promise<{ items: T[]; total: number }>,
  pageSize = 100,
  maxRows = 5000,
): Promise<T[]> {
  const all: T[] = [];
  let page = 1;
  while (all.length < maxRows) {
    const res = await fetchPage(page, pageSize);
    all.push(...res.items);
    if (res.items.length < pageSize || all.length >= res.total) {
      break;
    }
    page += 1;
  }
  return all;
}

export function printHtmlDocument(title: string, bodyHtml: string, landscape = false): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: ${landscape ? 'A4 landscape' : 'A4 portrait'}; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      font-size: 12px;
      line-height: 1.45;
      background: #ffffff;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand { font-size: 18px; font-weight: 700; color: #0f172a; }
    .brand-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .doc-title { text-align: right; }
    .doc-title h1 { margin: 0; font-size: 20px; font-weight: 700; color: #0f172a; }
    .doc-meta { font-size: 11px; color: #475569; margin-top: 3px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
    .box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f8fafc;
    }
    .box-title {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      margin-bottom: 6px;
    }
    .kv-row { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0; }
    .kv-label { color: #475569; }
    .kv-val { font-weight: 600; color: #0f172a; text-align: right; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th {
      background: #f1f5f9;
      color: #334155;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 7px 8px;
      border-bottom: 1.5px solid #94a3b8;
      text-align: left;
    }
    td {
      padding: 6px 8px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .totals { width: 260px; margin-left: auto; border-top: 1.5px solid #cbd5e1; padding-top: 8px; }
    .totals-grand { font-size: 15px; font-weight: 700; border-top: 1.5px solid #0f172a; padding-top: 6px; margin-top: 6px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      border: 1px solid #cbd5e1;
      background: #f1f5f9;
    }
    .footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      font-size: 10px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 1500);
    }
  };

  setTimeout(triggerPrint, 80);
}

export function printTableReport(
  title: string,
  subtitle: string,
  headers: string[],
  rows: CellValue[][],
): void {
  const ths = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const trs = rows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c ?? '—')}</td>`).join('')}</tr>`)
    .join('');

  const body = `
    <div class="doc-header">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="brand-sub">Operational Export Report</div>
      </div>
      <div class="doc-title">
        <h1>${escapeHtml(title)}</h1>
        <div class="doc-meta">${escapeHtml(subtitle)} · Generated ${escapeHtml(new Date().toLocaleString())}</div>
      </div>
    </div>
    <table>
      <thead><tr>${ths}</tr></thead>
      <tbody>${trs}</tbody>
    </table>
    <div class="footer">
      <span>Total records: ${rows.length}</span>
      <span>Printed from RentACar Business POS</span>
    </div>`;

  printHtmlDocument(title, body, headers.length > 5);
}
