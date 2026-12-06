import type { ClientWorkspaceResponse } from '../features/clients/clientsApi';
import type { fetchInvoiceDetail, PaymentRow } from '../features/finance/financeApi';
import type {
  ConditionReportDetailPayload,
  ReservationWorkspace,
} from '../features/reservations/reservationsApi';
import { escapeHtml, printHtmlDocument } from './exportUtils';

export type InvoiceDetailPayload = Awaited<ReturnType<typeof fetchInvoiceDetail>>;

export function printInvoiceDocument(detail: InvoiceDetailPayload): void {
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

  const body = `
    <div class="doc-header">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="brand-sub">Fiscal Billing Document</div>
      </div>
      <div class="doc-title">
        <h1>${escapeHtml(inv.invoiceType)} ${escapeHtml(inv.invoiceNumber)}</h1>
        <div class="doc-meta">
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
        <div class="box-title">Document Details</div>
        <div class="kv-row"><span class="kv-label">Reservation #</span><span class="kv-val mono">#${inv.reservationID}</span></div>
        <div class="kv-row"><span class="kv-label">Currency</span><span class="kv-val">${escapeHtml(inv.currencyCode)}</span></div>
        <div class="kv-row"><span class="kv-label">Issued By</span><span class="kv-val">${escapeHtml(inv.issuedBy ?? 'System')}</span></div>
        ${inv.voidReason ? `<div class="kv-row"><span class="kv-label">Void Reason</span><span class="kv-val">${escapeHtml(inv.voidReason)}</span></div>` : ''}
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
      <div class="kv-row"><span class="kv-label">Subtotal</span><span class="kv-val">€${Number(inv.subtotal).toFixed(2)}</span></div>
      ${Number(inv.discount ?? 0) > 0 ? `<div class="kv-row"><span class="kv-label">Discount</span><span class="kv-val">-€${Number(inv.discount).toFixed(2)}</span></div>` : ''}
      <div class="kv-row"><span class="kv-label">Tax Total</span><span class="kv-val">€${Number(inv.taxTotal).toFixed(2)}</span></div>
      <div class="kv-row totals-grand"><span>Total Due</span><span>€${Number(inv.total).toFixed(2)} ${escapeHtml(inv.currencyCode)}</span></div>
    </div>

    <div class="footer">
      <span>Document ID: ${inv.invoiceID} · ${escapeHtml(inv.invoiceNumber)}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtmlDocument(inv.invoiceNumber, body);
}

export function printPaymentReceipt(
  p: Pick<
    PaymentRow,
    'receiptNumber' | 'reservationID' | 'paymentType' | 'amount' | 'currencyCode' | 'amountBase' | 'method' | 'reference' | 'paidAt' | 'receivedBy'
  >,
  extra?: { clientName?: string },
): void {
  const body = `
    <div class="doc-header">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="brand-sub">Official Payment Receipt</div>
      </div>
      <div class="doc-title">
        <h1>Receipt ${escapeHtml(p.receiptNumber)}</h1>
        <div class="doc-meta">Paid: ${escapeHtml(new Date(p.paidAt).toLocaleString())}</div>
      </div>
    </div>

    <div class="box" style="margin-bottom: 16px;">
      <div class="box-title">Transaction Summary</div>
      <div class="kv-row"><span class="kv-label">Receipt Number</span><span class="kv-val mono">${escapeHtml(p.receiptNumber)}</span></div>
      <div class="kv-row"><span class="kv-label">Reservation #</span><span class="kv-val mono">#${p.reservationID}</span></div>
      ${extra?.clientName ? `<div class="kv-row"><span class="kv-label">Client</span><span class="kv-val">${escapeHtml(extra.clientName)}</span></div>` : ''}
      <div class="kv-row"><span class="kv-label">Payment Type</span><span class="kv-val">${escapeHtml(p.paymentType)}</span></div>
      <div class="kv-row"><span class="kv-label">Payment Method</span><span class="kv-val">${escapeHtml(p.method)}</span></div>
      ${p.reference ? `<div class="kv-row"><span class="kv-label">Reference</span><span class="kv-val mono">${escapeHtml(p.reference)}</span></div>` : ''}
      <div class="kv-row"><span class="kv-label">Received By</span><span class="kv-val">${escapeHtml(p.receivedBy ?? 'POS Counter')}</span></div>
      <div class="kv-row totals-grand">
        <span>Amount Paid</span>
        <span>${Number(p.amount).toFixed(2)} ${escapeHtml(p.currencyCode)}${p.currencyCode !== 'EUR' ? ` (€${Number(p.amountBase).toFixed(2)})` : ''}</span>
      </div>
    </div>

    <div class="footer">
      <span>Thank you for choosing RentACar</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtmlDocument(`Receipt-${p.receiptNumber}`, body);
}

export function printReservationSummary(ws: ReservationWorkspace): void {
  const r = ws.reservation;
  const bal = ws.balance;
  const chargesHtml = ws.charges.length
    ? ws.charges
        .map(
          (ch) => `
          <tr>
            <td>${escapeHtml(ch.chargeType)}</td>
            <td>${escapeHtml(ch.description)}</td>
            <td class="num">${ch.quantity}</td>
            <td class="num">€${Number(ch.unitAmount).toFixed(2)}</td>
            <td class="num"><strong>€${Number(ch.amount).toFixed(2)}</strong></td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="5" style="color:#64748b;">No itemized extra charges recorded.</td></tr>`;

  const paymentsHtml = ws.payments.length
    ? ws.payments
        .map(
          (p) => `
          <tr>
            <td class="mono">${escapeHtml(p.receiptNumber)}</td>
            <td>${escapeHtml(p.paymentType)}</td>
            <td>${escapeHtml(p.method)}</td>
            <td>${escapeHtml(new Date(p.paidAt).toLocaleString())}</td>
            <td class="num">${Number(p.amount).toFixed(2)} ${escapeHtml(p.currencyCode)}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="5" style="color:#64748b;">No payments recorded yet.</td></tr>`;

  const body = `
    <div class="doc-header">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="brand-sub">Rental Agreement &amp; Booking Summary</div>
      </div>
      <div class="doc-title">
        <h1>Reservation #${r.reservationID}</h1>
        <div class="doc-meta">
          Status: <span class="badge">${escapeHtml(r.status)}</span>
          ${r.confirmedAt ? `· Confirmed by ${escapeHtml(r.confirmedBy ?? 'Admin')}` : r.status === 'Pending' ? '· Awaiting Admin Confirmation' : ''}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-title">Customer &amp; Driver</div>
        <div class="kv-row"><span class="kv-label">Name</span><span class="kv-val">${escapeHtml(r.clientName)}</span></div>
        <div class="kv-row"><span class="kv-label">Email</span><span class="kv-val">${escapeHtml(r.clientEmail)}</span></div>
        <div class="kv-row"><span class="kv-label">Phone</span><span class="kv-val">${escapeHtml(r.clientPhone ?? '—')}</span></div>
      </div>
      <div class="box">
        <div class="box-title">Vehicle &amp; Route</div>
        <div class="kv-row"><span class="kv-label">Vehicle</span><span class="kv-val">${escapeHtml(`${r.brandName} ${r.modelName}`)}</span></div>
        <div class="kv-row"><span class="kv-label">Plate / Category</span><span class="kv-val mono">${escapeHtml(r.plate)} · ${escapeHtml(r.categoryName)}</span></div>
        <div class="kv-row"><span class="kv-label">Pick-up → Drop-off</span><span class="kv-val">${escapeHtml(`${r.pickupBranch} → ${r.dropoffPlace}`)}</span></div>
      </div>
    </div>

    <div class="box" style="margin-bottom:16px;">
      <div class="box-title">Schedule &amp; Mileage</div>
      <div class="grid-2" style="margin-bottom:0;">
        <div>
          <div class="kv-row"><span class="kv-label">Pick-up</span><span class="kv-val">${escapeHtml(new Date(r.startDate).toLocaleString())}</span></div>
          <div class="kv-row"><span class="kv-label">Return</span><span class="kv-val">${escapeHtml(new Date(r.endDate).toLocaleString())}</span></div>
        </div>
        <div>
          <div class="kv-row"><span class="kv-label">Start Mileage</span><span class="kv-val">${r.startMileage != null ? `${r.startMileage.toLocaleString()} km` : '—'}</span></div>
          <div class="kv-row"><span class="kv-label">End Mileage</span><span class="kv-val">${r.endMileage != null ? `${r.endMileage.toLocaleString()} km` : '—'}</span></div>
        </div>
      </div>
    </div>

    <div class="box-title">Charges</div>
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Description</th>
          <th class="num">Qty</th>
          <th class="num">Unit</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${chargesHtml}</tbody>
    </table>

    <div class="box-title">Payments &amp; Deposits</div>
    <table>
      <thead>
        <tr>
          <th>Receipt</th>
          <th>Type</th>
          <th>Method</th>
          <th>Date</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${paymentsHtml}</tbody>
    </table>

    ${
      bal
        ? `<div class="totals">
            <div class="kv-row"><span class="kv-label">Rental (after discount)</span><span class="kv-val">€${Number(bal.rentalDue).toFixed(2)}</span></div>
            <div class="kv-row"><span class="kv-label">Extra Charges + Tax</span><span class="kv-val">€${(Number(bal.charges) + Number(bal.tax)).toFixed(2)}</span></div>
            <div class="kv-row"><span class="kv-label">Total Due</span><span class="kv-val">€${Number(bal.totalDue).toFixed(2)}</span></div>
            <div class="kv-row"><span class="kv-label">Paid / Deposit Held</span><span class="kv-val">€${Number(bal.paid).toFixed(2)} / €${Number(bal.depositHeld).toFixed(2)}</span></div>
            <div class="kv-row totals-grand"><span>Remaining Balance</span><span>€${Number(bal.balance).toFixed(2)}</span></div>
          </div>`
        : ''
    }

    <div class="footer">
      <span>Reservation #${r.reservationID}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtmlDocument(`Reservation-${r.reservationID}`, body);
}

export function printClientSummary(ws: ClientWorkspaceResponse): void {
  const c = ws.client;
  const docsHtml = ws.verifications.length
    ? ws.verifications
        .map(
          (v) => `
          <tr>
            <td>${escapeHtml(v.documentType)}</td>
            <td class="mono">${escapeHtml(v.documentID)}</td>
            <td>${escapeHtml(v.documentCountry ?? '—')}</td>
            <td>${escapeHtml(v.expiryDate ?? '—')}</td>
            <td>${v.isVerified === 1 ? 'Verified' : 'Pending'}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="5" style="color:#64748b;">No documents on file.</td></tr>`;

  const resHtml = ws.reservations.length
    ? ws.reservations
        .slice(0, 20)
        .map(
          (r) => `
          <tr>
            <td class="mono">#${r.reservationID}</td>
            <td>${escapeHtml(`${r.brandName} ${r.modelName} (${r.plate})`)}</td>
            <td>${escapeHtml(`${new Date(r.startDate).toLocaleDateString()} – ${new Date(r.endDate).toLocaleDateString()}`)}</td>
            <td>${escapeHtml(r.status)}</td>
            <td class="num">€${Number(r.totalDue ?? 0).toFixed(2)}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="5" style="color:#64748b;">No reservations on file.</td></tr>`;

  const body = `
    <div class="doc-header">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="brand-sub">Client Profile &amp; Rental Statement</div>
      </div>
      <div class="doc-title">
        <h1>${escapeHtml(`${c.name} ${c.surname}`)}</h1>
        <div class="doc-meta">Client #${c.clientID} · ${escapeHtml(c.email)}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-title">Contact &amp; Address</div>
        <div class="kv-row"><span class="kv-label">Phone</span><span class="kv-val">${escapeHtml(c.phone ?? '—')}</span></div>
        <div class="kv-row"><span class="kv-label">Date of Birth</span><span class="kv-val">${escapeHtml(c.dateOfBirth ?? '—')}</span></div>
        <div class="kv-row"><span class="kv-label">Address</span><span class="kv-val">${escapeHtml([c.street, c.number, c.zip, c.cityName, c.countryName].filter(Boolean).join(', ') || '—')}</span></div>
      </div>
      <div class="box">
        <div class="box-title">Account Summary</div>
        <div class="kv-row"><span class="kv-label">Total Rentals</span><span class="kv-val">${c.totalRentals}</span></div>
        <div class="kv-row"><span class="kv-label">Lifetime Spend</span><span class="kv-val">€${Number(c.lifetimeSpend).toFixed(2)}</span></div>
        <div class="kv-row"><span class="kv-label">Loyalty Discount</span><span class="kv-val">${c.loyaltyDiscountPercent}%</span></div>
      </div>
    </div>

    <div class="box-title">Verification Documents</div>
    <table>
      <thead><tr><th>Type</th><th>Number</th><th>Country</th><th>Expiry</th><th>Status</th></tr></thead>
      <tbody>${docsHtml}</tbody>
    </table>

    <div class="box-title">Recent Reservations</div>
    <table>
      <thead><tr><th>#</th><th>Vehicle</th><th>Period</th><th>Status</th><th class="num">Total Due</th></tr></thead>
      <tbody>${resHtml}</tbody>
    </table>

    <div class="footer">
      <span>Client #${c.clientID}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtmlDocument(`Client-${c.clientID}`, body);
}

function resolveMediaUrl(fileReference: string): string {
  if (/^https?:\/\//i.test(fileReference) || fileReference.startsWith('data:')) {
    return fileReference;
  }
  try {
    return new URL(fileReference, window.location.origin).href;
  } catch {
    return fileReference;
  }
}

export function printConditionReportDocument(detail: ConditionReportDetailPayload): void {
  const r = detail.report;
  const fuelPct = Math.max(0, Math.min(100, Number(r.fuelPercent ?? 0)));

  const photosHtml = detail.photos.length
    ? `
      <div style="margin-top: 14px;">
        <div class="box-title">Inspection Photos (${detail.photos.length})</div>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;">
          ${detail.photos
            .map(
              (ph) => `
            <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; background: #fff;">
              <img src="${escapeHtml(resolveMediaUrl(ph.fileReference))}" alt="${escapeHtml(ph.caption ?? 'Inspection photo')}" style="width: 100%; height: 115px; object-fit: cover; border-radius: 4px; display: block;" />
              ${ph.caption ? `<div style="margin-top: 4px; font-size: 10px; color: #475569;">${escapeHtml(ph.caption)}</div>` : ''}
            </div>`,
            )
            .join('')}
        </div>
      </div>`
    : '';

  const compareHtml = detail.comparison
    ? `
      <div class="box" style="margin-bottom: 14px;">
        <div class="box-title">Pick-up vs Return Summary</div>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; font-size: 11px;">
          <div><strong>Pick-up:</strong> ${detail.comparison.pickupMileage !== null ? `${Number(detail.comparison.pickupMileage).toLocaleString()} km` : '—'} · ${detail.comparison.pickupFuel ?? '—'}%</div>
          <div><strong>Return:</strong> ${detail.comparison.returnMileage !== null ? `${Number(detail.comparison.returnMileage).toLocaleString()} km` : '—'} · ${detail.comparison.returnFuel ?? '—'}%</div>
          <div><strong>Driven / Fuel Used:</strong> ${detail.comparison.distanceDriven !== null ? `${Number(detail.comparison.distanceDriven).toLocaleString()} km` : '—'} · ${detail.comparison.fuelUsedPercent ?? '—'}%</div>
        </div>
      </div>`
    : '';

  const body = `
    <div class="doc-header">
      <div>
        <div class="brand">RentACar Platform</div>
        <div class="brand-sub">Vehicle Condition &amp; Handover Inspection Sheet</div>
      </div>
      <div class="doc-title">
        <h1>Inspection #${r.conditionID}</h1>
        <div class="doc-meta">
          Stage: <span class="badge">${escapeHtml(r.stage)}</span>
          · Recorded: ${escapeHtml(new Date(r.recordedAt).toLocaleString())}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-title">Vehicle &amp; Rental Itinerary</div>
        <div class="kv-row"><span class="kv-label">Reservation #</span><span class="kv-val mono">#${r.reservationID} (${escapeHtml(r.reservationStatus)})</span></div>
        <div class="kv-row"><span class="kv-label">Vehicle</span><span class="kv-val">${escapeHtml(`${r.brandName} ${r.modelName}`)}</span></div>
        <div class="kv-row"><span class="kv-label">Plate / Category</span><span class="kv-val mono">${escapeHtml(r.plate)} · ${escapeHtml(r.categoryName)}</span></div>
        <div class="kv-row"><span class="kv-label">Specs</span><span class="kv-val">${escapeHtml(`${r.transmission} · ${r.fuelType}${r.color ? ` · ${r.color}` : ''}`)}</span></div>
        <div class="kv-row"><span class="kv-label">Pick-up / Drop-off</span><span class="kv-val">${escapeHtml(r.pickupBranch)} → ${escapeHtml(r.dropoffPlace)}</span></div>
      </div>

      <div class="box">
        <div class="box-title">Customer &amp; Inspector</div>
        <div class="kv-row"><span class="kv-label">Customer</span><span class="kv-val">${escapeHtml(r.clientName)}</span></div>
        <div class="kv-row"><span class="kv-label">Email</span><span class="kv-val">${escapeHtml(r.clientEmail)}</span></div>
        ${r.clientPhone ? `<div class="kv-row"><span class="kv-label">Phone</span><span class="kv-val">${escapeHtml(r.clientPhone)}</span></div>` : ''}
        <div class="kv-row"><span class="kv-label">Rental Dates</span><span class="kv-val">${escapeHtml(new Date(r.startDate).toLocaleDateString())} – ${escapeHtml(new Date(r.endDate).toLocaleDateString())}</span></div>
        <div class="kv-row"><span class="kv-label">Recorded By</span><span class="kv-val">${escapeHtml(r.recordedBy ?? 'Staff')}</span></div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px;">
      <div class="box">
        <div class="box-title">Odometer Mileage</div>
        <div style="font-size: 16px; font-weight: 700;">${Number(r.mileage).toLocaleString()} km</div>
      </div>
      <div class="box">
        <div class="box-title">Fuel Level</div>
        <div style="font-size: 16px; font-weight: 700;">${fuelPct}%</div>
        <div style="margin-top: 6px; height: 7px; border-radius: 4px; background: #e2e8f0; overflow: hidden;">
          <div style="width: ${fuelPct}%; height: 100%; background: #2563eb;"></div>
        </div>
      </div>
      <div class="box">
        <div class="box-title">Cleanliness</div>
        <div style="font-size: 16px; font-weight: 700;">${r.isClean === 1 ? 'Clean / Ready' : 'Requires Cleaning'}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-title">Existing Damage / Marks</div>
        <div style="min-height: 44px; white-space: pre-wrap;">${escapeHtml(r.existingDamage || 'No existing damage noted.')}</div>
      </div>
      <div class="box">
        <div class="box-title">Inspector Remarks</div>
        <div style="min-height: 44px; white-space: pre-wrap;">${escapeHtml(r.notes || 'No additional remarks.')}</div>
      </div>
    </div>

    ${compareHtml}
    ${photosHtml}

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 26px; page-break-inside: avoid;">
      <div style="border-top: 1px solid #94a3b8; padding-top: 8px; font-size: 11px;">
        <div style="font-weight: 700; color: #0f172a;">Staff / Inspector Confirmation</div>
        <div style="color: #64748b; margin-top: 2px;">${escapeHtml(r.recordedBy ?? 'Authorized Staff')} · Date: _______________</div>
        <div style="margin-top: 28px; border-bottom: 1px dashed #cbd5e1;"></div>
      </div>
      <div style="border-top: 1px solid #94a3b8; padding-top: 8px; font-size: 11px;">
        <div style="font-weight: 700; color: #0f172a;">Customer / Driver Signature</div>
        <div style="color: #64748b; margin-top: 2px;">${escapeHtml(r.clientName)} acknowledges recorded condition &amp; fuel/mileage.</div>
        <div style="margin-top: 28px; border-bottom: 1px dashed #cbd5e1;"></div>
      </div>
    </div>

    <div class="footer">
      <span>Condition Report #${r.conditionID} · Reservation #${r.reservationID}</span>
      <span>Printed ${escapeHtml(new Date().toLocaleString())}</span>
    </div>`;

  printHtmlDocument(`Condition-${r.conditionID}-Res-${r.reservationID}`, body);
}
