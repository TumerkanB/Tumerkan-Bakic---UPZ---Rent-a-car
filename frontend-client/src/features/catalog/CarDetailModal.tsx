import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Fuel,
  Gauge,
  Loader2,
  MapPin,
  Minus,
  Palette,
  Percent,
  Phone,
  Plus,
  RotateCcw,
  Shield,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ROUTES } from '../../config/constants';
import { ApiError } from '../../lib/apiClient';
import { fetchAccountOverview, type AccountVerification } from '../account/clientAccountApi';
import {
  getLicenceVerificationStatus,
  VerificationRequestForm,
} from '../account/VerificationRequestForm';
import { fetchGeo, type GeoCountry } from '../auth/clientAuthApi';
import { useClientAuth } from '../auth/ClientAuthContext';
import {
  createClientReservation,
  fetchClientBookingQuote,
  fetchPublicBookingQuote,
  fetchPublicCarDetail,
  type BookingExtraSelection,
  type ClientBookingQuoteResponse,
  type PublicCarDetailResponse,
} from './catalogApi';

interface CarDetailModalProps {
  carID: number;
  initialStartDate: string;
  initialEndDate: string;
  onClose: () => void;
  verifications?: AccountVerification[];
  countries?: GeoCountry[];
  onVerificationUpdated?: () => Promise<void> | void;
}

export function CarDetailModal({
  carID,
  initialStartDate,
  initialEndDate,
  onClose,
  verifications: externalVerifications,
  countries: externalCountries,
  onVerificationUpdated,
}: CarDetailModalProps) {
  const { client } = useClientAuth();
  const [detail, setDetail] = useState<PublicCarDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [dropoffLocationID, setDropoffLocationID] = useState('');
  const [extraQuantities, setExtraQuantities] = useState<Record<number, number>>({});
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [quote, setQuote] = useState<ClientBookingQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [reserving, setReserving] = useState(false);
  const [reserveError, setReserveError] = useState<string | null>(null);
  const [createdReservationId, setCreatedReservationId] = useState<number | null>(null);

  const [verifications, setVerifications] = useState<AccountVerification[]>(externalVerifications ?? []);
  const [countries, setCountries] = useState<GeoCountry[]>(externalCountries ?? []);
  const [loadingVerif, setLoadingVerif] = useState(false);
  const [showRequestForm, setShowRequestForm] = useState(false);

  const selectedExtras = useMemo<BookingExtraSelection[]>(
    () =>
      Object.entries(extraQuantities)
        .filter(([, qty]) => qty > 0)
        .map(([id, quantity]) => ({ extraID: Number(id), quantity })),
    [extraQuantities],
  );

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setActiveImgIdx(0);
    setCreatedReservationId(null);
    setReserveError(null);
    setStartDate(initialStartDate);
    setEndDate(initialEndDate);
    setExtraQuantities({});
    setPromoInput('');
    setAppliedPromoCode('');
    setQuote(null);
    setQuoteError(null);

    fetchPublicCarDetail(carID, initialStartDate || undefined, initialEndDate || undefined)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setDropoffLocationID(
          res.dropoffLocations[0] ? String(res.dropoffLocations[0].dropoffLocationID) : '',
        );
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load vehicle details');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [carID]);

  useEffect(() => {
    setReserveError(null);
    if (!startDate || !endDate) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }
    if (new Date(endDate).getTime() <= new Date(startDate).getTime()) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError('Return date and time must be after pick-up date and time');
      return;
    }

    let active = true;
    setQuoteLoading(true);
    setQuoteError(null);

    const timer = window.setTimeout(() => {
      const request = client
        ? fetchClientBookingQuote({
            carID,
            startDate,
            endDate,
            dropoffLocationID: dropoffLocationID ? Number(dropoffLocationID) : undefined,
            promoCode: appliedPromoCode || undefined,
            extras: selectedExtras,
          })
        : fetchPublicBookingQuote({
            carID,
            startDate,
            endDate,
            dropoffLocationID: dropoffLocationID ? Number(dropoffLocationID) : undefined,
            extras: selectedExtras,
          });

      request
        .then((res) => {
          if (!active) return;
          setQuote(res);
        })
        .catch((err) => {
          if (!active) return;
          setQuote(null);
          setQuoteError(err instanceof ApiError ? err.message : 'Unable to calculate live quote');
        })
        .finally(() => {
          if (active) setQuoteLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [client?.clientID, carID, startDate, endDate, dropoffLocationID, appliedPromoCode, selectedExtras]);

  useEffect(() => {
    if (externalVerifications) setVerifications(externalVerifications);
  }, [externalVerifications]);

  useEffect(() => {
    if (externalCountries) setCountries(externalCountries);
  }, [externalCountries]);

  useEffect(() => {
    if (!client) return;
    let active = true;
    const needOverview = externalVerifications === undefined;
    const needGeo = !externalCountries || externalCountries.length === 0;
    if (!needOverview && !needGeo) return;

    if (needOverview) setLoadingVerif(true);
    Promise.all([
      needOverview ? fetchAccountOverview() : Promise.resolve(null),
      needGeo ? fetchGeo() : Promise.resolve(null),
    ])
      .then(([ov, geoRes]) => {
        if (!active) return;
        if (ov) setVerifications(ov.verifications);
        if (geoRes) setCountries(geoRes.countries);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active && needOverview) setLoadingVerif(false);
      });

    return () => {
      active = false;
    };
  }, [client?.clientID]);

  const licenceStatus = getLicenceVerificationStatus(verifications, endDate);

  function adjustExtraQuantity(extraID: number, delta: number) {
    setExtraQuantities((prev) => {
      const nextQty = Math.max(0, Math.min(20, (prev[extraID] ?? 0) + delta));
      const copy = { ...prev };
      if (nextQty === 0) {
        delete copy[extraID];
      } else {
        copy[extraID] = nextQty;
      }
      return copy;
    });
  }

  function handleApplyPromo() {
    const normalized = promoInput.trim().toUpperCase();
    setPromoInput(normalized);
    setAppliedPromoCode(normalized);
  }

  function handleClearPromo() {
    setPromoInput('');
    setAppliedPromoCode('');
  }

  async function handleReserve() {
    if (!startDate || !endDate) {
      setReserveError('Please choose both pick-up and return date/time.');
      return;
    }
    const pendingPromo = (appliedPromoCode || promoInput).trim().toUpperCase();
    if (appliedPromoCode && quote?.promo && !quote.promo.applied) {
      setReserveError(quote.promo.error ?? 'Remove or fix the invalid promo code before reserving.');
      return;
    }
    setReserving(true);
    setReserveError(null);
    try {
      const res = await createClientReservation({
        carID,
        startDate,
        endDate,
        dropoffLocationID: dropoffLocationID ? Number(dropoffLocationID) : undefined,
        promoCode: pendingPromo || undefined,
        extras: selectedExtras.length > 0 ? selectedExtras : undefined,
      });
      setCreatedReservationId(res.reservationID);
    } catch (err) {
      setReserveError(err instanceof ApiError ? err.message : 'Unable to complete reservation');
    } finally {
      setReserving(false);
    }
  }

  const images = detail?.images ?? [];
  const activeImage = images[activeImgIdx] ?? images[0];
  const car = detail?.car;
  const rentalExtras = detail?.rentalExtras ?? [];

  const fallbackRentalDays = (() => {
    if (!startDate || !endDate) return 1;
    const diffMs = new Date(endDate).getTime() - new Date(startDate).getTime();
    if (!Number.isFinite(diffMs) || diffMs <= 0) return 1;
    return Math.max(1, Math.ceil(diffMs / 86_400_000));
  })();
  const selectedDropoff = detail?.dropoffLocations.find(
    (d) => String(d.dropoffLocationID) === dropoffLocationID,
  );
  const fallbackOneWayFee =
    car && selectedDropoff && selectedDropoff.branchID !== car.branchID
      ? Number(selectedDropoff.dropoffFee ?? 0)
      : 0;
  const fallbackExtrasLines = rentalExtras
    .map((ex) => {
      const qty = extraQuantities[ex.extraID] ?? 0;
      if (qty <= 0) return null;
      const unitAmount =
        ex.pricingType === 'PerDay' ? Number(ex.unitPrice) * fallbackRentalDays : Number(ex.unitPrice);
      return {
        extraID: ex.extraID,
        extraName: ex.extraName,
        pricingType: ex.pricingType,
        unitPrice: Number(ex.unitPrice),
        quantity: qty,
        unitAmount: Math.round(unitAmount * 100) / 100,
        lineTotal: Math.round(unitAmount * qty * 100) / 100,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const fallbackExtrasTotal =
    Math.round(fallbackExtrasLines.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
  const datesMatchInitial = startDate === initialStartDate && endDate === initialEndDate;
  const fallbackBaseRental =
    !quoteError && datesMatchInitial && car?.periodTotalPrice !== null && car?.periodTotalPrice !== undefined
      ? Number(car.periodTotalPrice)
      : null;
  const fallbackEstimatedTotal =
    fallbackBaseRental !== null
      ? Math.round((fallbackBaseRental + fallbackOneWayFee + fallbackExtrasTotal) * 100) / 100
      : null;

  const displayDailyRate =
    quote?.dailyRate ??
    (car?.dailyRate !== null && car?.dailyRate !== undefined ? Number(car.dailyRate) : null);
  const displayRentalDays = quote?.rentalDays ?? fallbackRentalDays;
  const displayBaseRental = quote?.baseRentalTotal ?? fallbackBaseRental;
  const displayOneWayFee = quote?.oneWayFee ?? fallbackOneWayFee;
  const displayExtrasLines = quote?.extras ?? fallbackExtrasLines;
  const displayExtrasTotal = quote?.extrasTotal ?? fallbackExtrasTotal;
  const displayEstimatedTotal = quote?.estimatedTotal ?? fallbackEstimatedTotal;
  const displayDeposit = quote?.depositAmount ?? (car ? Number(car.depositAmount) : 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {(car?.manufacturerLogo ?? car?.brandLogo) && (
              <img
                src={(car?.manufacturerLogo ?? car?.brandLogo)!}
                alt={car?.brandName ?? 'Brand'}
                className="h-6 w-6 shrink-0 object-contain"
              />
            )}
            <h2 className="truncate text-lg font-semibold text-slate-900">
              {car ? `${car.brandName} ${car.modelName}` : 'Vehicle Details'}
            </h2>
            {car && (
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                {car.categoryName}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Loading vehicle details...</div>
          ) : loadError || !car ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {loadError ?? 'Vehicle not found'}
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Gallery & Specs */}
              <div className="space-y-4 lg:col-span-7">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {activeImage ? (
                    <img
                      src={activeImage.fileReference}
                      alt={activeImage.caption ?? `${car.brandName} ${car.modelName}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400">
                      <Car className="h-12 w-12" />
                    </div>
                  )}

                  {images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveImgIdx((i) => (i - 1 + images.length) % images.length)}
                        className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-slate-800 shadow hover:bg-white"
                        aria-label="Previous photo"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveImgIdx((i) => (i + 1) % images.length)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-slate-800 shadow hover:bg-white"
                        aria-label="Next photo"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </>
                  )}

                  {activeImage?.caption && (
                    <div className="absolute bottom-2.5 left-2.5 rounded-md bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white">
                      {activeImage.caption}
                    </div>
                  )}
                </div>

                {images.length > 1 && (
                  <div className="grid grid-cols-4 gap-2">
                    {images.map((img, idx) => (
                      <button
                        key={img.imageID}
                        type="button"
                        onClick={() => setActiveImgIdx(idx)}
                        className={`overflow-hidden rounded-lg border-2 transition ${
                          idx === activeImgIdx ? 'border-blue-600' : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={img.fileReference}
                          alt={img.caption ?? `Photo ${idx + 1}`}
                          className="aspect-[16/10] w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Vehicle Specifications
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-slate-700">
                    <div className="flex items-center gap-2">
                      <Tag className="h-4 w-4 text-slate-400" />
                      <span>Transmission: <strong className="text-slate-900">{car.transmission}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Fuel className="h-4 w-4 text-slate-400" />
                      <span>Fuel: <strong className="text-slate-900">{car.fuelType}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Gauge className="h-4 w-4 text-slate-400" />
                      <span>Mileage: <strong className="text-slate-900">{car.currentMileage.toLocaleString()} km</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Palette className="h-4 w-4 text-slate-400" />
                      <span>Color: <strong className="text-slate-900">{car.color ?? 'Standard'}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Car className="h-4 w-4 text-slate-400" />
                      <span>Plate: <strong className="font-mono text-slate-900">{car.plate}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-slate-400" />
                      <span>Deposit: <strong className="text-slate-900">€{Number(car.depositAmount).toFixed(2)}</strong></span>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-slate-200 pt-3 text-xs text-slate-600 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        Pick-up: <strong className="text-slate-800">{car.branchName}</strong> ({car.pickupCityName}, {car.pickupCountryName})
                      </span>
                    </div>
                    {car.branchPhone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        <span>Branch phone: {car.branchPhone}</span>
                      </div>
                    )}
                    {car.categoryDescription && (
                      <p className="pt-1 text-slate-500">{car.categoryDescription}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Pricing & Reserve */}
              <div className="space-y-4 lg:col-span-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
                  <div className="flex items-baseline justify-between border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-xs text-slate-500">Daily rate</div>
                      <div className="text-2xl font-bold text-slate-900">
                        {displayDailyRate !== null ? `€${displayDailyRate.toFixed(2)}` : '—'}
                        <span className="text-sm font-normal text-slate-500"> / day</span>
                      </div>
                    </div>
                    {quoteLoading ? (
                      <div className="text-right">
                        <div className="text-xs text-slate-500 flex items-center justify-end gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Re-quoting...
                        </div>
                        <div className="text-lg font-semibold text-blue-700/70">
                          {displayEstimatedTotal !== null ? `€${displayEstimatedTotal.toFixed(2)}` : '—'}
                        </div>
                      </div>
                    ) : (
                      displayEstimatedTotal !== null && (
                        <div className="text-right">
                          <div className="text-xs text-slate-500">Estimated total</div>
                          <div className="text-lg font-semibold text-blue-700">
                            €{displayEstimatedTotal.toFixed(2)}
                          </div>
                        </div>
                      )
                    )}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          Pick-up date &amp; time
                        </label>
                        {initialStartDate &&
                          initialEndDate &&
                          (startDate !== initialStartDate || endDate !== initialEndDate) && (
                            <button
                              type="button"
                              onClick={() => {
                                setStartDate(initialStartDate);
                                setEndDate(initialEndDate);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Reset dates
                            </button>
                          )}
                      </div>
                      <input
                        type="datetime-local"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        Return date &amp; time
                      </label>
                      <input
                        type="datetime-local"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Drop-off location
                      </label>
                      <select
                        value={dropoffLocationID}
                        onChange={(e) => setDropoffLocationID(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        {detail?.dropoffLocations.map((dl) => (
                          <option key={dl.dropoffLocationID} value={dl.dropoffLocationID}>
                            {dl.locationName} ({dl.cityName})
                            {dl.branchID !== car.branchID && Number(dl.dropoffFee) > 0
                              ? ` (+€${Number(dl.dropoffFee).toFixed(2)} one-way)`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {!startDate || !endDate ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        Select pick-up and return dates to check live availability and dynamic pricing.
                      </div>
                    ) : quoteLoading ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-800">
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        Checking availability &amp; live quote...
                      </div>
                    ) : (
                      !quoteError &&
                      quote && (
                        <div
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                            quote.isAvailable
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-red-200 bg-red-50 text-red-700'
                          }`}
                        >
                          {quote.isAvailable ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span>
                                Available for selected dates ({displayRentalDays}{' '}
                                {displayRentalDays === 1 ? 'day' : 'days'})
                              </span>
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                              <span>
                                {quote.unavailableReason ?? 'Vehicle is not available for selected dates'}
                              </span>
                            </>
                          )}
                        </div>
                      )
                    )}

                    {rentalExtras.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-medium text-slate-700">
                            Optional extras &amp; add-ons
                          </label>
                          <span className="text-[11px] text-slate-500">
                            {displayExtrasTotal > 0
                              ? `+€${displayExtrasTotal.toFixed(2)} (${displayRentalDays}d)`
                              : `${displayRentalDays} day${displayRentalDays === 1 ? '' : 's'}`}
                          </span>
                        </div>
                        <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                          {rentalExtras.map((extra) => {
                            const qty = extraQuantities[extra.extraID] ?? 0;
                            const unitRate = Number(extra.unitPrice);
                            const periodUnit =
                              extra.pricingType === 'PerDay' ? unitRate * displayRentalDays : unitRate;
                            const lineCost = Math.round(periodUnit * qty * 100) / 100;
                            return (
                              <div
                                key={extra.extraID}
                                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                  qty > 0
                                    ? 'border-blue-300 bg-blue-50/70'
                                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => adjustExtraQuantity(extra.extraID, qty > 0 ? -qty : 1)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="truncate font-medium text-slate-800">{extra.extraName}</div>
                                  <div className="text-[11px] text-slate-500">
                                    €{unitRate.toFixed(2)} {extra.pricingType === 'PerDay' ? '/ day' : 'flat'}
                                    {qty > 0 ? ` · +€${lineCost.toFixed(2)}` : ''}
                                  </div>
                                </button>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label={`Decrease ${extra.extraName}`}
                                    disabled={qty === 0}
                                    onClick={() => adjustExtraQuantity(extra.extraID, -1)}
                                    className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="w-5 text-center font-semibold text-slate-800">{qty}</span>
                                  <button
                                    type="button"
                                    aria-label={`Increase ${extra.extraName}`}
                                    disabled={qty >= 20}
                                    onClick={() => adjustExtraQuantity(extra.extraID, 1)}
                                    className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5 pt-1">
                      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <Percent className="h-3.5 w-3.5 text-slate-400" />
                        Promo code
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyPromo();
                            }
                          }}
                          placeholder="Enter promo code"
                          maxLength={30}
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs uppercase placeholder:normal-case"
                        />
                        {appliedPromoCode && (
                          <button
                            type="button"
                            onClick={handleClearPromo}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!promoInput.trim() || !client}
                          onClick={handleApplyPromo}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-45"
                        >
                          Apply
                        </button>
                      </div>
                      {!client && (
                        <p className="text-[11px] text-slate-500">
                          Sign in to validate promo codes and apply loyalty tier discounts.
                        </p>
                      )}
                      {client && quote?.promo && (
                        <div
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] ${
                            quote.promo.applied
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {quote.promo.applied ? (
                            <span className="font-medium">
                              {quote.promo.code} applied (-€{quote.promo.promoDiscountAmount.toFixed(2)})
                              {quote.promo.description ? ` · ${quote.promo.description}` : ''}
                            </span>
                          ) : (
                            <span>{quote.promo.error}</span>
                          )}
                        </div>
                      )}
                    </div>

                    {quoteError && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                        {quoteError}
                      </div>
                    )}

                    {displayBaseRental !== null && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                        <div className="flex justify-between text-slate-700">
                          <span>
                            Base rental ({displayRentalDays} day{displayRentalDays === 1 ? '' : 's'})
                          </span>
                          <span className="font-medium">€{displayBaseRental.toFixed(2)}</span>
                        </div>

                        {quote && quote.appliedDiscountAmount > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <span>
                              {quote.appliedDiscountSource === 'Promo'
                                ? `Promo (${quote.promo?.code ?? appliedPromoCode})`
                                : `Loyalty discount (${quote.loyaltyDiscountPercent}%)`}
                            </span>
                            <span className="font-medium">-€{quote.appliedDiscountAmount.toFixed(2)}</span>
                          </div>
                        )}

                        {displayOneWayFee > 0 && (
                          <div className="flex justify-between text-slate-700">
                            <span>One-way drop-off fee</span>
                            <span className="font-medium">+€{displayOneWayFee.toFixed(2)}</span>
                          </div>
                        )}

                        {displayExtrasLines.map((line) => (
                          <div key={line.extraID} className="flex justify-between text-slate-700">
                            <span>
                              {line.extraName}
                              {line.quantity > 1 ? ` × ${line.quantity}` : ''}
                            </span>
                            <span className="font-medium">+€{line.lineTotal.toFixed(2)}</span>
                          </div>
                        ))}

                        {quote && quote.taxAmount > 0 && (
                          <div className="flex justify-between text-slate-700">
                            <span>Estimated tax</span>
                            <span className="font-medium">+€{quote.taxAmount.toFixed(2)}</span>
                          </div>
                        )}

                        <div className="border-t border-slate-200 pt-1.5 flex justify-between font-semibold text-slate-900">
                          <span>Estimated total</span>
                          <span>€{(displayEstimatedTotal ?? displayBaseRental).toFixed(2)}</span>
                        </div>

                        {displayDeposit > 0 && (
                          <div className="flex justify-between text-[11px] text-slate-500">
                            <span>Refundable security deposit</span>
                            <span>€{displayDeposit.toFixed(2)} (at pick-up)</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {client && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Driver verification
                          </div>
                          {loadingVerif ? (
                            <p className="mt-0.5 text-xs text-slate-500">Checking licence status...</p>
                          ) : licenceStatus.state === 'verified' ? (
                            <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                Verified licence ({licenceStatus.doc.documentID})
                                {licenceStatus.doc.expiryDate ? ` · exp ${licenceStatus.doc.expiryDate}` : ''}
                              </span>
                            </div>
                          ) : licenceStatus.state === 'pending' ? (
                            <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                Verification requested ({licenceStatus.doc.documentID}) · Pending review
                              </span>
                            </div>
                          ) : licenceStatus.state === 'expires_before_return' ? (
                            <div className="mt-1 flex items-start gap-1.5 text-xs font-medium text-amber-800">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                              <span>
                                Verified licence expires ({licenceStatus.doc.expiryDate}) before your return date.
                              </span>
                            </div>
                          ) : (
                            <div className="mt-1 flex items-start gap-1.5 text-xs text-slate-700">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                              <span>No verified driving licence on file. You can request verification now.</span>
                            </div>
                          )}
                        </div>

                        {!loadingVerif && !showRequestForm && licenceStatus.state !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => setShowRequestForm(true)}
                            className="shrink-0 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            {licenceStatus.state === 'pending' ? 'Submit another' : 'Request verification'}
                          </button>
                        )}
                      </div>

                      {showRequestForm && (
                        <div className="border-t border-slate-200 pt-3">
                          <VerificationRequestForm
                            compact
                            countries={countries}
                            submitLabel="Send verification request"
                            onCancel={() => setShowRequestForm(false)}
                            onSubmitted={async () => {
                              const ov = await fetchAccountOverview();
                              setVerifications(ov.verifications);
                              await onVerificationUpdated?.();
                              setShowRequestForm(false);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {reserveError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 space-y-1.5">
                      <div>{reserveError}</div>
                      {/(verif|licen|document|expir)/i.test(reserveError) && (
                        <div className="flex flex-wrap items-center gap-3">
                          {client && (
                            <button
                              type="button"
                              onClick={() => setShowRequestForm(true)}
                              className="font-semibold text-blue-700 underline hover:text-blue-800"
                            >
                              Request verification now
                            </button>
                          )}
                          <Link
                            to={ROUTES.ACCOUNT}
                            onClick={onClose}
                            className="font-semibold text-slate-700 underline hover:text-slate-900"
                          >
                            Go to My Account
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  {createdReservationId ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-2">
                      <div className="flex items-center gap-2 font-semibold">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        Booking Request #{createdReservationId} Submitted
                      </div>
                      <p className="text-xs text-emerald-800">
                        Your reservation is awaiting confirmation from an administrator before pick-up. You can track
                        status, request a date change, or cancel anytime in your account.
                      </p>
                      {(licenceStatus.state === 'missing' || licenceStatus.state === 'expires_before_return') &&
                        !showRequestForm && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-1.5">
                            <div>Submit your driving licence before pickup so staff can verify it in advance.</div>
                            <button
                              type="button"
                              onClick={() => setShowRequestForm(true)}
                              className="inline-flex items-center rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              Request verification now
                            </button>
                          </div>
                        )}
                      <Link
                        to={`${ROUTES.ACCOUNT}?tab=reservations`}
                        className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Manage booking in My Account
                      </Link>
                    </div>
                  ) : client ? (
                    <button
                      type="button"
                      disabled={
                        reserving ||
                        quoteLoading ||
                        !startDate ||
                        !endDate ||
                        Boolean(quoteError) ||
                        (quote !== null && !quote.isAvailable)
                      }
                      onClick={handleReserve}
                      className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {reserving
                        ? 'Reserving...'
                        : quote !== null && !quote.isAvailable
                          ? 'Unavailable for selected dates'
                          : 'Reserve this vehicle'}
                    </button>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center space-y-2.5">
                      <p className="text-xs text-slate-600">
                        Sign in to your client account to reserve this vehicle.
                      </p>
                      <div className="flex gap-2">
                        <Link
                          to={ROUTES.LOGIN}
                          className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Sign in
                        </Link>
                        <Link
                          to={ROUTES.REGISTER}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Register
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
