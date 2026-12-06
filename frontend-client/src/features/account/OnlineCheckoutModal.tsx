import { Building2, CheckCircle2, CreditCard, Lock, Printer, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/apiClient';
import { printClientPaymentReceipt } from '../../lib/exportPrint';
import {
  payClientReservation,
  type AccountCurrency,
  type AccountPayment,
  type AccountProfile,
  type AccountReservation,
} from './clientAccountApi';

interface OnlineCheckoutModalProps {
  reservation: AccountReservation;
  profile: AccountProfile;
  currencies: AccountCurrency[];
  initialType?: 'Deposit' | 'Payment';
  onClose: () => void;
  onPaid: () => Promise<void>;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function OnlineCheckoutModal({
  reservation: r,
  profile,
  currencies,
  initialType,
  onClose,
  onPaid,
}: OnlineCheckoutModalProps) {
  const canPayDeposit =
    (r.status === 'Pending' || r.status === 'Active') &&
    round2(Number(r.depositAmount ?? 0) - Number(r.depositHeld ?? 0)) > 0;
  const remainingDepositBase = canPayDeposit
    ? Math.max(0, round2(Number(r.depositAmount ?? 0) - Number(r.depositHeld ?? 0)))
    : 0;
  const remainingBalanceBase = Math.max(0, round2(Number(r.balance ?? 0)));

  const defaultType: 'Deposit' | 'Payment' =
    initialType === 'Deposit' && canPayDeposit
      ? 'Deposit'
      : initialType === 'Payment' && remainingBalanceBase > 0
        ? 'Payment'
        : canPayDeposit
          ? 'Deposit'
          : 'Payment';

  const baseCurrency = currencies.find((c) => Number(c.isBase) === 1)?.currencyCode ?? 'EUR';

  const [paymentType, setPaymentType] = useState<'Deposit' | 'Payment'>(defaultType);
  const [currencyCode, setCurrencyCode] = useState<string>(baseCurrency);
  const [method, setMethod] = useState<'Card' | 'BankTransfer'>('Card');
  const [amountInput, setAmountInput] = useState<string>(() =>
    (defaultType === 'Deposit' ? remainingDepositBase : remainingBalanceBase).toFixed(2),
  );

  const [cardholderName, setCardholderName] = useState(`${profile.name} ${profile.surname}`.trim());
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [bankReference, setBankReference] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<AccountPayment | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const activeCurrency = currencies.find((c) => c.currencyCode === currencyCode);
  const exchangeRate = Number(activeCurrency?.exchangeRateToBase ?? 1) || 1;
  const maxBaseForType = paymentType === 'Deposit' ? remainingDepositBase : remainingBalanceBase;
  const maxInCurrency = round2(maxBaseForType / exchangeRate);

  function switchPaymentType(nextType: 'Deposit' | 'Payment') {
    setPaymentType(nextType);
    setError(null);
    const nextMaxBase = nextType === 'Deposit' ? remainingDepositBase : remainingBalanceBase;
    setAmountInput(round2(nextMaxBase / exchangeRate).toFixed(2));
  }

  function handleCurrencyChange(nextCode: string) {
    setCurrencyCode(nextCode);
    setError(null);
    const nextRate = Number(currencies.find((c) => c.currencyCode === nextCode)?.exchangeRateToBase ?? 1) || 1;
    setAmountInput(round2(maxBaseForType / nextRate).toFixed(2));
  }

  function fillTestCard() {
    if (!cardholderName.trim()) {
      setCardholderName(`${profile.name} ${profile.surname}`.trim() || 'Test Cardholder');
    }
    setCardNumber('4242 4242 4242 4242');
    setExpiry('12/29');
    setCvc('424');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedAmount = round2(Number(amountInput));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }
    if (parsedAmount > maxInCurrency + 0.01) {
      setError(`Amount cannot exceed ${maxInCurrency.toFixed(2)} ${currencyCode}.`);
      return;
    }

    let cardLast4: string | undefined;
    if (method === 'Card') {
      const digits = cardNumber.replace(/\D/g, '');
      if (cardholderName.trim().length < 2) {
        setError('Please enter the cardholder full name.');
        return;
      }
      if (digits.length < 13 || digits.length > 16) {
        setError('Enter a valid 13–16 digit card number.');
        return;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
        setError('Enter a valid expiry date in MM/YY format.');
        return;
      }
      if (!/^\d{3,4}$/.test(cvc.trim())) {
        setError('Enter a valid 3 or 4 digit CVC security code.');
        return;
      }
      cardLast4 = digits.slice(-4);
    }

    setSubmitting(true);
    try {
      const res = await payClientReservation(r.reservationID, {
        paymentType,
        amount: parsedAmount,
        currencyCode,
        method,
        cardholderName: method === 'Card' ? cardholderName.trim() : undefined,
        cardLast4,
        bankReference: method === 'BankTransfer' ? bankReference.trim() || undefined : undefined,
      });
      setReceipt(res.payment);
      await onPaid();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process online payment.');
    } finally {
      setSubmitting(false);
    }
  }

  const convertedBase = round2((Number(amountInput) || 0) * exchangeRate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-blue-600">
              <Lock className="h-3.5 w-3.5" />
              Online Checkout
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900">
              Reservation #{r.reservationID} · {r.brandName} {r.modelName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {receipt ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Payment Confirmed
              </div>
              <p className="text-xs text-emerald-900">
                Receipt <span className="font-mono font-semibold">{receipt.receiptNumber}</span> has been recorded on
                your booking.
              </p>
              <div className="grid grid-cols-2 gap-2 border-t border-emerald-200/80 pt-2 text-xs">
                <div>
                  <span className="text-emerald-700">Type:</span>{' '}
                  <strong>{receipt.paymentType}</strong>
                </div>
                <div className="text-right">
                  <span className="text-emerald-700">Paid:</span>{' '}
                  <strong>
                    {Number(receipt.amount).toFixed(2)} {receipt.currencyCode}
                  </strong>
                </div>
                {receipt.reference && (
                  <div className="col-span-2 truncate text-emerald-800">
                    Reference: <span className="font-mono">{receipt.reference}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => printClientPaymentReceipt(receipt, profile)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            {/* Payment Type Tabs */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!canPayDeposit}
                onClick={() => switchPaymentType('Deposit')}
                className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  paymentType === 'Deposit'
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Security Deposit</div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  {canPayDeposit ? `Remaining: €${remainingDepositBase.toFixed(2)}` : 'Covered / N/A'}
                </div>
              </button>

              <button
                type="button"
                disabled={remainingBalanceBase <= 0}
                onClick={() => switchPaymentType('Payment')}
                className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  paymentType === 'Payment'
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Rental Balance</div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  {remainingBalanceBase > 0 ? `Due: €${remainingBalanceBase.toFixed(2)}` : 'Paid in full'}
                </div>
              </button>
            </div>

            {/* Amount & Currency */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className={currencies.length > 1 ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Amount ({currencyCode})</label>
                  <button
                    type="button"
                    onClick={() => setAmountInput(maxInCurrency.toFixed(2))}
                    className="text-[11px] font-medium text-blue-600 hover:underline"
                  >
                    Max ({maxInCurrency.toFixed(2)})
                  </button>
                </div>
                <input
                  type="number"
                  required
                  min="0.01"
                  max={maxInCurrency + 0.01}
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium focus:border-blue-600 focus:outline-none"
                />
                {currencyCode !== baseCurrency && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Converted total: €{convertedBase.toFixed(2)} {baseCurrency} (rate {exchangeRate})
                  </p>
                )}
              </div>

              {currencies.length > 1 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Currency</label>
                  <select
                    value={currencyCode}
                    onChange={(e) => handleCurrencyChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {currencies.map((c) => (
                      <option key={c.currencyCode} value={c.currencyCode}>
                        {c.currencyCode}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Method Selector */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">Payment method</span>
                {method === 'Card' && (
                  <button
                    type="button"
                    onClick={fillTestCard}
                    className="text-[11px] font-medium text-blue-600 hover:underline"
                  >
                    Use test Visa ••4242
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMethod('Card')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    method === 'Card'
                      ? 'border-blue-600 bg-white text-blue-700 shadow-2xs'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Debit / Credit Card
                </button>
                <button
                  type="button"
                  onClick={() => setMethod('BankTransfer')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    method === 'BankTransfer'
                      ? 'border-blue-600 bg-white text-blue-700 shadow-2xs'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Instant Bank Transfer
                </button>
              </div>

              {method === 'Card' ? (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Cardholder name</label>
                    <input
                      type="text"
                      required
                      value={cardholderName}
                      onChange={(e) => setCardholderName(e.target.value)}
                      placeholder="Name on card"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Card number</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                      placeholder="4242 4242 4242 4242"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Expiry (MM/YY)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={expiry}
                        onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                        placeholder="12/29"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">CVC</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={cvc}
                        onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="123"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="pt-1 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Transfer reference / memo (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={bankReference}
                    onChange={(e) => setBankReference(e.target.value)}
                    placeholder={`RES-${r.reservationID}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500">
                    An instant payment reference will be attached to your booking receipt.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Encrypted test checkout · Official receipt issued
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting
                    ? 'Processing...'
                    : `Pay ${(Number(amountInput) || 0).toFixed(2)} ${currencyCode}`}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
