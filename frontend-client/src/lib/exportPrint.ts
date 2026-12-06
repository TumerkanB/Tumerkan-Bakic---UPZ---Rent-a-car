import type {
  AccountInvoiceDetailResponse,
  AccountPayment,
  AccountProfile,
  AccountReservation,
} from '../features/account/clientAccountApi';

type Cell = string | number | boolean | null | undefined;

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeCell(value: Cell): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s.trim())) {
    return `'${s}`;
  }
  return s;
}

export function exportClientCsv(filename: string, headers: string[], rows: Cell[][]): void {
  const headerLine = headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(',');
  const dataLines = rows.map((row) =>
    row.map((cell) => `"${sanitizeCell(cell).replace(/"/g, '""')}"`).join(','),
  );
  const blob = new Blob(['\uFEFF' + [headerLine, ...dataLines].join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printHtml(title: string, bodyHtml: string): void {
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
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.5; margin: 0; }
    .head { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .brand { font-size: 18px; font-weight: 700; }
    .sub { font-size: 11px; color: #64748b; }
    .right { text-align: right; }
    .right h1 { margin: 0; font-size: 18px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; margin-bottom: 14px; background: #f8fafc; }
    .box-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 6px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .row { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
    .val { font-weight: 600; text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; border: 1px solid #cbd5e1; background: #f1f5f9; font-size: 10px; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 11px; }
    th { text-align: left; border-bottom: 1.5px solid #0f172a; padding: 6px 8px; font-size: 10px; text-transform: uppercase; color: #475569; }
    td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; }
    .num { text-align: right; white-space: nowrap; }
    .totals { max-width: 280px; margin-left: auto; margin-top: 12px; }
    .grand { font-size: 15px; font-weight: 700; border-top: 1.5px solid #0f172a; padding-top: 8px; margin-top: 8px; }
    .foot { margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 10px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 1500);
    }
  }, 80);
}

export function printClientBooking(r: AccountReservation, profile: AccountProfile): void {
  const statusLabel =
    r.status === 'Pending'
      ? r.confirmedAt
        ? 'Confirmed'
        : 'Awaiting Admin Confirmation'
      : r.status;

  const html = `
    <div class="head">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="sub">Customer Booking Summary</div>
      </div>
      <div class="right">
        <h1>Reservation #${r.reservationID}</h1>
        <div class="sub">Status: ${escapeHtml(statusLabel)}</div>
      </div>
    </div>

    <div class="box">
      <div class="box-title">Customer</div>
      <div class="row"><span>Name</span><span class="val">${escapeHtml(`${profile.name} ${profile.surname}`)}</span></div>
      <div class="row"><span>Email</span><span class="val">${escapeHtml(profile.email)}</span></div>
      ${profile.phone ? `<div class="row"><span>Phone</span><span class="val">${escapeHtml(profile.phone)}</span></div>` : ''}
    </div>

    <div class="box">
      <div class="box-title">Vehicle &amp; Itinerary</div>
      <div class="row"><span>Vehicle</span><span class="val">${escapeHtml(`${r.brandName} ${r.modelName}`)} (${escapeHtml(r.plate)})</span></div>
      <div class="row"><span>Category / Specs</span><span class="val">${escapeHtml(`${r.categoryName} · ${r.transmission} · ${r.fuelType}`)}</span></div>
      <div class="row"><span>Pick-up Location</span><span class="val">${escapeHtml(r.pickupBranch)}</span></div>
      <div class="row"><span>Drop-off Location</span><span class="val">${escapeHtml(r.dropoffPlace)}</span></div>
      <div class="row"><span>Pick-up Date &amp; Time</span><span class="val">${escapeHtml(new Date(r.startDate).toLocaleString())}</span></div>
      <div class="row"><span>Return Date &amp; Time</span><span class="val">${escapeHtml(new Date(r.endDate).toLocaleString())}</span></div>
    </div>

    <div class="box">
      <div class="box-title">Billing Summary</div>
      <div class="row"><span>Total Due</span><span class="val">€${Number(r.totalDue ?? r.totalPrice ?? 0).toFixed(2)}</span></div>
      <div class="row"><span>Paid</span><span class="val">€${Number(r.paid ?? 0).toFixed(2)}</span></div>
      <div class="row"><span>Deposit Held</span><span class="val">€${Number(r.depositHeld ?? 0).toFixed(2)}</span></div>
      <div class="row grand"><span>Remaining Balance</span><span>€${Number(r.balance ?? 0).toFixed(2)}</span></div>
    </div>

    <div class="foot">
      <span>Reservation #${r.reservationID}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtml(`Booking-${r.reservationID}`, html);
}

export function printClientPaymentReceipt(p: AccountPayment, profile: AccountProfile): void {
  const html = `
    <div class="head">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="sub">Customer Payment Receipt</div>
      </div>
      <div class="right">
        <h1>Receipt ${escapeHtml(p.receiptNumber)}</h1>
        <div class="sub">${escapeHtml(new Date(p.paidAt).toLocaleString())}</div>
      </div>
    </div>

    <div class="box">
      <div class="box-title">Payment Details</div>
      <div class="row"><span>Receipt Number</span><span class="val">${escapeHtml(p.receiptNumber)}</span></div>
      <div class="row"><span>Reservation #</span><span class="val">#${p.reservationID}</span></div>
      <div class="row"><span>Customer</span><span class="val">${escapeHtml(`${profile.name} ${profile.surname}`)}</span></div>
      <div class="row"><span>Payment Type</span><span class="val">${escapeHtml(p.paymentType)}</span></div>
      <div class="row"><span>Payment Method</span><span class="val">${escapeHtml(p.method)}</span></div>
      ${p.reference ? `<div class="row"><span>Reference</span><span class="val">${escapeHtml(p.reference)}</span></div>` : ''}
      <div class="row grand"><span>Amount Paid</span><span>${Number(p.amount).toFixed(2)} ${escapeHtml(p.currencyCode)}${p.currencyCode !== 'EUR' ? ` (€${Number(p.amountBase).toFixed(2)})` : ''}</span></div>
    </div>

    <div class="foot">
      <span>Receipt ${escapeHtml(p.receiptNumber)}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtml(`Receipt-${p.receiptNumber}`, html);
}

export function printClientInvoiceDocument(detail: AccountInvoiceDetailResponse): void {
  const inv = detail.invoice;
  const lineRows = detail.lines
    .map(
      (l) => `
      <tr>
        <td class="mono">${l.lineNo}</td>
        <td>${escapeHtml(l.description)}</td>
        <td class="num">${l.quantity}</td>
        <td class="num">€${Number(l.unitAmount).toFixed(2)}</td>
        <td class="num">${Number(l.taxRatePercent ?? 0).toFixed(1)}% (€${Number(l.taxAmount).toFixed(2)})</td>
        <td class="num"><strong>€${Number(l.amount).toFixed(2)}</strong></td>
      </tr>`,
    )
    .join('');

  const vehicleInfo =
    inv.brandName && inv.modelName
      ? `${inv.brandName} ${inv.modelName}${inv.carPlate ? ` (${inv.carPlate})` : ''}`
      : inv.carPlate ?? '—';

  const html = `
    <div class="head">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="sub">Fiscal Billing Document</div>
      </div>
      <div class="right">
        <h1>${escapeHtml(inv.invoiceType)} ${escapeHtml(inv.invoiceNumber)}</h1>
        <div class="sub">
          Status: <span class="badge">${escapeHtml(inv.status)}</span>
          · Issued: ${escapeHtml(new Date(inv.issuedAt).toLocaleString())}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-title">Bill To</div>
        <div style="font-weight: 700; margin-bottom: 4px;">${escapeHtml(inv.customerName)}</div>
        ${inv.customerEmail ? `<div>${escapeHtml(inv.customerEmail)}</div>` : ''}
        ${inv.customerAddress ? `<div style="color:#475569; margin-top:2px;">${escapeHtml(inv.customerAddress)}</div>` : ''}
      </div>
      <div class="box">
        <div class="box-title">Booking &amp; Document Info</div>
        <div class="row"><span>Reservation #</span><span class="val mono">#${inv.reservationID}</span></div>
        <div class="row"><span>Vehicle</span><span class="val">${escapeHtml(vehicleInfo)}</span></div>
        <div class="row"><span>Currency</span><span class="val">${escapeHtml(inv.currencyCode)}</span></div>
        ${inv.issuedBy ? `<div class="row"><span>Issued By</span><span class="val">${escapeHtml(inv.issuedBy)}</span></div>` : ''}
        ${inv.voidReason ? `<div class="row"><span>Void Reason</span><span class="val">${escapeHtml(inv.voidReason)}</span></div>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Description</th>
          <th class="num">Qty</th>
          <th class="num">Unit Price</th>
          <th class="num">Tax</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${lineRows}</tbody>
    </table>

    <div class="totals">
      <div class="row"><span>Subtotal</span><span class="val">€${Number(inv.subtotal).toFixed(2)}</span></div>
      ${Number(inv.discount ?? 0) > 0 ? `<div class="row"><span>Discount included</span><span class="val">-€${Number(inv.discount).toFixed(2)}</span></div>` : ''}
      <div class="row"><span>Tax Total</span><span class="val">€${Number(inv.taxTotal).toFixed(2)}</span></div>
      <div class="row grand"><span>Total</span><span>€${Number(inv.total).toFixed(2)} ${escapeHtml(inv.currencyCode)}</span></div>
    </div>

    <div class="foot">
      <span>Document ID: ${inv.invoiceID} · ${escapeHtml(inv.invoiceNumber)}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtml(inv.invoiceNumber, html);
}
