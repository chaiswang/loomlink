import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  Clipboard,
  ImagePlus,
  Info,
  Loader2,
  PackageCheck,
  Search,
  Truck,
  X,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  FulfillmentState,
  PublicOrder,
  ReportPaymentInput,
} from "@shared/orders";
import { fulfillmentStates } from "@shared/orders";
import type { Language } from "@shared/i18n";
import { useLanguage } from "../contexts/LanguageContext";
import { orderText, type OrderTextKey } from "@shared/orderText";
import OrderReceipt, { type OrderReceiptPurpose } from "./OrderReceipt";
import {
  encodePaymentSlip,
  getPublicOrder,
  isDefinitiveOrderRejection,
  loadCustomerOrderContext,
  loadLastOrderReference,
  maxPaymentSlipBytes,
  paymentReviewRefreshInterval,
  OrderApiError,
  PaymentSlipFileError,
  reportOrderPayment,
  type CustomerOrderContext,
} from "../lib/orderApi";

type OrderTrackingProps = {
  navigationRequest?: {
    reference: string;
    openPaymentReport: boolean;
    nonce: number;
    context?: CustomerOrderContext;
  } | null;
};

const referencePattern = /^LL-[0-9A-F]{32}$/;
const fulfillmentTitles: Record<FulfillmentState, OrderTextKey> = {
  pending: "pending",
  supplier_ordered: "supplier_ordered",
  in_transit_vietnam: "in_transit_vietnam",
  halfway: "halfway",
  arrived_laos: "arrived_laos",
  laos_warehouse: "laos_warehouse",
  local_delivery: "local_delivery",
  delivered: "delivered",
};

function localeFor(language: Language): string {
  return { lo: "lo-LA", th: "th-TH", en: "en-US", vi: "vi-VN" }[language];
}

function formatLak(language: Language, amount: number): string {
  return `${new Intl.NumberFormat(localeFor(language), { maximumFractionDigits: 0 }).format(amount)} LAK`;
}

function formatDate(language: Language, value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeFor(language), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function localDateTimeValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function eventTitle(kind: string, language: Language): string {
  const key: OrderTextKey | null =
    kind === "created"
      ? "event_created"
      : kind === "payment"
        ? "event_payment"
        : kind === "fulfillment"
          ? "event_fulfillment"
          : null;
  return key ? orderText(language, key) : "";
}

function stateKey(value: string): OrderTextKey | null {
  return value in fulfillmentTitles ||
    value === "unpaid" ||
    value === "reported" ||
    value === "verified" ||
    value === "rejected"
    ? (value as OrderTextKey)
    : null;
}

function getErrorText(error: unknown, language: Language): OrderTextKey {
  if (error instanceof OrderApiError && error.status === 404)
    return "orderNotFound";
  return "lookupError";
}

export default function OrderTracking({
  navigationRequest = null,
}: OrderTrackingProps) {
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  const [initialReference] = useState(() => loadLastOrderReference());
  const [referenceInput, setReferenceInput] = useState(initialReference ?? "");
  const [lookup, setLookup] = useState(initialReference);
  const currentLookupRef = useRef(initialReference);
  const reportDefaultsForRef = useRef<string | null>(null);
  const slipInputRef = useRef<HTMLInputElement>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [formError, setFormError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reportNeedsReconciliation, setReportNeedsReconciliation] =
    useState(false);
  const [reportError, setReportError] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptPurpose, setReceiptPurpose] =
    useState<OrderReceiptPurpose>("order");
  const [amountLak, setAmountLak] = useState("");
  const [transferredAt, setTransferredAt] = useState("");
  const [transferReference, setTransferReference] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [copied, setCopied] = useState(false);
  const [customerContext, setCustomerContext] =
    useState<CustomerOrderContext | null>(() =>
      initialReference ? loadCustomerOrderContext(initialReference) : null
    );
  const [selectedSlip, setSelectedSlip] = useState<File | null>(null);
  const [slipError, setSlipError] = useState<OrderTextKey | null>(null);
  const [slipPreviewUrl, setSlipPreviewUrl] = useState<string | null>(null);

  const queryKey = ["public-order", lookup, reloadToken] as const;
  const query = useQuery({
    queryKey,
    enabled: !!lookup,
    retry: false,
    refetchInterval: reviewQuery =>
      paymentReviewRefreshInterval(reviewQuery.state.data?.paymentState),
    refetchIntervalInBackground: false,
    queryFn: async () => {
      if (!lookup) throw new Error("Missing order reference");
      return (await getPublicOrder(lookup)).order;
    },
  });

  function clearReportFields() {
    reportDefaultsForRef.current = null;
    setAmountLak("");
    setTransferredAt("");
    setTransferReference("");
    setTransferNote("");
    setSelectedSlip(null);
    setSlipError(null);
    if (slipInputRef.current) slipInputRef.current.value = "";
  }

  function resetReportState() {
    setReportOpen(false);
    setReporting(false);
    setReconciling(false);
    setReportNeedsReconciliation(false);
    setReportError(false);
    setReportSuccess(false);
    setReceiptOpen(false);
    setCustomerContext(null);
    reportDefaultsForRef.current = null;
    clearReportFields();
  }

  function changeOrderLookup(reference: string) {
    if (reference !== currentLookupRef.current) resetReportState();
    currentLookupRef.current = reference;
    setCustomerContext(loadCustomerOrderContext(reference));
    setLookup(reference);
  }

  useEffect(() => {
    if (!selectedSlip) {
      setSlipPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedSlip);
    setSlipPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedSlip]);

  useEffect(() => {
    if (!reportOpen || !query.data) return;
    if (reportDefaultsForRef.current === query.data.reference) return;
    reportDefaultsForRef.current = query.data.reference;
    setAmountLak(String(query.data.subtotalLak));
    setTransferredAt(localDateTimeValue(new Date()));
  }, [reportOpen, query.data]);

  async function reconcileReport(
    reference: string,
    reportQueryKey: typeof queryKey
  ) {
    if (currentLookupRef.current === reference) setReconciling(true);
    try {
      const refreshed = await getPublicOrder(reference);
      queryClient.setQueryData(reportQueryKey, refreshed.order);
      if (currentLookupRef.current === reference) {
        const alreadyReceived =
          refreshed.order.paymentState === "reported" ||
          refreshed.order.paymentState === "verified";
        setReportNeedsReconciliation(false);
        setReportError(!alreadyReceived);
        setReportSuccess(alreadyReceived);
        if (alreadyReceived) {
          setReportOpen(false);
          setReceiptPurpose("payment");
          setReceiptOpen(true);
          clearReportFields();
        }
      }
    } catch {
      if (currentLookupRef.current === reference) {
        setReportNeedsReconciliation(true);
        setReportError(true);
      }
    } finally {
      if (currentLookupRef.current === reference) setReconciling(false);
    }
  }

  useEffect(() => {
    if (!navigationRequest) return;
    const normalized = navigationRequest.reference.trim().toUpperCase();
    setReferenceInput(normalized);
    setFormError("");
    setReceiptOpen(false);
    const sameLookup = normalized === currentLookupRef.current;
    if (!sameLookup) changeOrderLookup(normalized);
    else
      setCustomerContext(
        navigationRequest.context ?? loadCustomerOrderContext(normalized)
      );
    if (navigationRequest.context)
      setCustomerContext(navigationRequest.context);
    setReportOpen(navigationRequest.openPaymentReport);
    setReportError(false);
    setReportSuccess(false);
    if (sameLookup) setReloadToken(token => token + 1);
  }, [navigationRequest]);

  const order = query.data;
  const canReport =
    !!order &&
    (order.paymentState === "unpaid" || order.paymentState === "rejected") &&
    !reportNeedsReconciliation;

  useEffect(() => {
    if (!reportOpen || !canReport || receiptOpen || !order) return;
    const frame = window.requestAnimationFrame(() => {
      slipInputRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      slipInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [reportOpen, canReport, receiptOpen, order?.reference]);

  function lookupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reporting) return;
    const normalized = referenceInput.trim().toUpperCase();
    if (!referencePattern.test(normalized)) {
      setFormError(orderText(language, "invalidReference"));
      return;
    }
    setFormError("");
    setReportOpen(false);
    if (normalized === currentLookupRef.current)
      setReloadToken(token => token + 1);
    else changeOrderLookup(normalized);
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || !canReport || reporting) return;
    const slip = selectedSlip;
    if (!slip) {
      setSlipError("slipRequired");
      return;
    }
    const amount = Number(amountLak);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setReportError(true);
      return;
    }
    const date = new Date(transferredAt);
    if (!Number.isFinite(date.getTime())) {
      setReportError(true);
      return;
    }
    setReporting(true);
    setReportError(false);
    setReportSuccess(false);
    const reportReference = order.reference;
    try {
      const slipUpload = await encodePaymentSlip(slip);
      if (currentLookupRef.current !== reportReference || selectedSlip !== slip)
        return;
      const payload: ReportPaymentInput = {
        amountLak: amount,
        transferredAt: date.toISOString(),
        reference: transferReference.trim() || undefined,
        note: transferNote.trim() || undefined,
        slip: slipUpload,
      };
      const response = await reportOrderPayment(reportReference, payload);
      queryClient.setQueryData(queryKey, response.order);
      if (currentLookupRef.current === reportReference) {
        setReportOpen(false);
        setReportSuccess(true);
        setReceiptPurpose("payment");
        setReceiptOpen(true);
        clearReportFields();
      }
    } catch (error) {
      if (currentLookupRef.current === reportReference) {
        if (error instanceof PaymentSlipFileError) setSlipError(error.code);
        setReportError(true);
      }
      if (
        !(error instanceof PaymentSlipFileError) &&
        (!isDefinitiveOrderRejection(error) ||
          (error instanceof OrderApiError && error.status === 409))
      ) {
        if (currentLookupRef.current === reportReference)
          setReportNeedsReconciliation(true);
        await reconcileReport(reportReference, queryKey);
      }
    } finally {
      if (currentLookupRef.current === reportReference) setReporting(false);
    }
  }

  async function copyReference() {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const notFound =
    query.error instanceof OrderApiError && query.error.status === 404;
  const events = [...(order?.events ?? [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const activeStep = order
    ? fulfillmentStates.indexOf(order.fulfillmentState)
    : 0;

  return (
    <section id="tracking" className="order-tracking-section section">
      <div className="wrap">
        <div className="order-tracking-heading">
          <p className="eyebrow">{orderText(language, "trackingEyebrow")}</p>
          <h2>{orderText(language, "trackingTitle")}</h2>
          <p>{orderText(language, "trackingSubtitle")}</p>
        </div>
        <div className="order-tracking-panel">
          <form className="order-lookup-form" onSubmit={lookupOrder}>
            <label className="order-lookup-input">
              <Search size={19} aria-hidden="true" />
              <span className="sr-only">
                {orderText(language, "orderReference")}
              </span>
              <input
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={35}
                value={referenceInput}
                disabled={reporting}
                onChange={event =>
                  setReferenceInput(event.target.value.toUpperCase())
                }
                placeholder={orderText(language, "trackingPlaceholder")}
                aria-invalid={!!formError}
              />
            </label>
            <button
              className="button button-orange"
              type="submit"
              disabled={query.isFetching || reporting}
            >
              {query.isFetching ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <Search size={16} />
              )}
              {orderText(language, "lookupOrder")}
            </button>
          </form>
          <p className="order-lookup-hint">
            {orderText(language, "lookupHint")}
          </p>
          {formError && (
            <p className="order-error" role="alert">
              {formError}
            </p>
          )}
          {!lookup && !query.isFetching && (
            <div className="order-tracking-placeholder">
              <PackageCheck size={27} />
              <p>{orderText(language, "lookupHint")}</p>
            </div>
          )}
          {query.isFetching && (
            <div className="order-tracking-state" role="status">
              <Loader2 size={23} className="spin" />
              {orderText(language, "loadingOrder")}
            </div>
          )}
          {query.isError && !query.isFetching && (
            <div className="order-tracking-state" role="alert">
              <p>{orderText(language, getErrorText(query.error, language))}</p>
              {notFound && lookup && (
                <button
                  className="button button-outline"
                  type="button"
                  onClick={() => void query.refetch()}
                >
                  {orderText(language, "lookupOrder")}
                </button>
              )}
            </div>
          )}
          {order && (
            <div className="order-tracking-result">
              <div className="order-private-reference">
                <div>
                  <span>{orderText(language, "orderReference")}</span>
                  <strong>{order.reference}</strong>
                </div>
                <div className="order-private-actions">
                  <button
                    className="order-copy-button"
                    type="button"
                    onClick={() => void copyReference()}
                  >
                    <Clipboard size={15} />
                    {copied
                      ? orderText(language, "copied")
                      : orderText(language, "copyReference")}
                  </button>
                  <button
                    className="order-copy-button"
                    type="button"
                    onClick={() => {
                      setReceiptPurpose(
                        order.paymentState === "reported" ||
                          order.paymentState === "verified" ||
                          order.paymentState === "rejected"
                          ? "payment"
                          : "order"
                      );
                      setReceiptOpen(true);
                    }}
                  >
                    <PackageCheck size={15} />
                    {orderText(language, "viewReceipt")}
                  </button>
                </div>
              </div>
              <p className="order-privacy-warning">
                {orderText(language, "referenceCapabilityWarning")}
              </p>
              <div className="order-status-grid">
                <div className="order-status-card">
                  <span>{orderText(language, "paymentState")}</span>
                  <strong
                    className={`order-status-pill is-${order.paymentState}`}
                  >
                    {orderText(language, order.paymentState)}
                  </strong>
                </div>
                <div className="order-status-card">
                  <span>{orderText(language, "fulfillmentState")}</span>
                  <strong className="order-status-pill is-fulfillment">
                    {orderText(
                      language,
                      fulfillmentTitles[order.fulfillmentState]
                    )}
                  </strong>
                </div>
              </div>
              {order.paymentState === "reported" && (
                <p className="order-status-notice">
                  {orderText(language, "paymentReportPending")}
                </p>
              )}
              {order.paymentState === "verified" && (
                <p className="order-status-notice is-verified">
                  {orderText(language, "paymentVerifiedNote")}
                </p>
              )}
              {order.paymentState === "rejected" && (
                <p className="order-error" role="alert">
                  {orderText(language, "paymentRejectedNote")}
                </p>
              )}
              {reportSuccess &&
                (order.paymentState === "reported" ||
                  order.paymentState === "verified") && (
                  <p className="order-status-notice">
                    {orderText(
                      language,
                      order.paymentState === "verified"
                        ? "paymentVerifiedNote"
                        : "reportSent"
                    )}
                  </p>
                )}
              <section
                className="order-summary-block"
                aria-label={orderText(language, "orderSummary")}
              >
                <h3>{orderText(language, "orderSummary")}</h3>
                <dl>
                  <div>
                    <dt>{orderText(language, "itemCount")}</dt>
                    <dd>
                      {new Intl.NumberFormat(localeFor(language)).format(
                        order.itemCount
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{orderText(language, "productSubtotal")}</dt>
                    <dd>{formatLak(language, order.subtotalLak)}</dd>
                  </div>
                  <div>
                    <dt>{orderText(language, "shippingAmount")}</dt>
                    <dd>
                      {order.shippingLak === null
                        ? orderText(language, "shippingNotSet")
                        : formatLak(language, order.shippingLak)}
                    </dd>
                  </div>
                  <div>
                    <dt>{orderText(language, "createdAt")}</dt>
                    <dd>{formatDate(language, order.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>{orderText(language, "updatedAt")}</dt>
                    <dd>{formatDate(language, order.updatedAt)}</dd>
                  </div>
                </dl>
              </section>
              <section className="order-fulfillment-block">
                <div className="order-block-heading">
                  <div>
                    <h3>{orderText(language, "fulfillmentProgress")}</h3>
                    <p>{orderText(language, "manualFulfillmentNote")}</p>
                  </div>
                  <Truck size={21} aria-hidden="true" />
                </div>
                <ol className="order-fulfillment-timeline">
                  {fulfillmentStates.map((step, index) => {
                    const done = index < activeStep;
                    const current = index === activeStep;
                    return (
                      <li
                        className={
                          done ? "is-done" : current ? "is-current" : "is-next"
                        }
                        key={step}
                      >
                        <span className="order-step-node">
                          {done ? (
                            <Check size={17} />
                          ) : current ? (
                            <PackageCheck size={16} />
                          ) : (
                            index + 1
                          )}
                        </span>
                        <span className="order-step-label">
                          {orderText(language, fulfillmentTitles[step])}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
              <section className="order-history-block">
                <h3>{orderText(language, "publicHistory")}</h3>
                {events.length ? (
                  <ol className="order-event-list">
                    {events.map((event, index) => {
                      const state = stateKey(event.toState);
                      const title = eventTitle(event.kind, language);
                      return (
                        <li key={`${event.createdAt}-${event.kind}-${index}`}>
                          <span className="order-event-dot" />
                          <div>
                            <strong>
                              {title}
                              {state ? ` · ${orderText(language, state)}` : ""}
                            </strong>
                            <time dateTime={event.createdAt}>
                              {formatDate(language, event.createdAt)}
                            </time>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="order-empty-events">
                    {orderText(language, "noEvents")}
                  </p>
                )}
              </section>
              <section className="order-report-section">
                <div className="order-report-heading">
                  <div>
                    <h3>{orderText(language, "reportTransfer")}</h3>
                    <p>{orderText(language, "manualVerificationWarning")}</p>
                  </div>
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={!canReport || reporting}
                    onClick={() => setReportOpen(value => !value)}
                  >
                    {orderText(
                      language,
                      order.paymentState === "rejected"
                        ? "uploadNewSlip"
                        : "reportTransfer"
                    )}
                  </button>
                </div>
                {!canReport && !reportNeedsReconciliation && (
                  <p className="order-report-disabled">
                    {orderText(language, "reportDisabled")}
                  </p>
                )}
                {reportError && (
                  <p className="order-error" role="alert">
                    {orderText(
                      language,
                      reportNeedsReconciliation
                        ? "reportStatusUnconfirmed"
                        : "reportError"
                    )}
                  </p>
                )}
                {reportNeedsReconciliation && order && (
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={reconciling || reporting}
                    onClick={() =>
                      void reconcileReport(order.reference, queryKey)
                    }
                  >
                    {reconciling && <Loader2 size={16} className="spin" />}
                    {orderText(language, "refreshOrderStatus")}
                  </button>
                )}
                {reportOpen && canReport && !receiptOpen && (
                  <form
                    className="order-report-form"
                    onSubmit={event => void submitReport(event)}
                  >
                    <label className="order-field order-report-reference">
                      <span>{orderText(language, "orderReference")}</span>
                      <input type="text" value={order.reference} readOnly />
                    </label>
                    <p className="order-auto-filled-notice">
                      <Info size={16} aria-hidden="true" />
                      {orderText(language, "autoFilledInfo")}
                    </p>
                    <section
                      className="order-report-context"
                      aria-label={orderText(language, "orderSummary")}
                    >
                      <h4>{orderText(language, "orderSummary")}</h4>
                      {order.items && order.items.length > 0 && (
                        <ul>
                          {order.items.map((item, index) => (
                            <li key={`${item.productId}-${index}`}>
                              <span>
                                {item.names[language]}{" "}
                                <small>× {item.quantity}</small>
                              </span>
                              <strong>
                                {formatLak(language, item.lineTotalLak)}
                              </strong>
                            </li>
                          ))}
                        </ul>
                      )}
                      <dl>
                        <div>
                          <dt>{orderText(language, "productSubtotal")}</dt>
                          <dd>{formatLak(language, order.subtotalLak)}</dd>
                        </div>
                        <div>
                          <dt>{orderText(language, "shippingAmount")}</dt>
                          <dd>
                            {order.shippingLak === null
                              ? orderText(language, "shippingNotSet")
                              : formatLak(language, order.shippingLak)}
                          </dd>
                        </div>
                        <div>
                          <dt>{orderText(language, "paymentState")}</dt>
                          <dd>{orderText(language, order.paymentState)}</dd>
                        </div>
                        <div>
                          <dt>{orderText(language, "fulfillmentState")}</dt>
                          <dd>
                            {orderText(
                              language,
                              fulfillmentTitles[order.fulfillmentState]
                            )}
                          </dd>
                        </div>
                      </dl>
                    </section>
                    {customerContext && !receiptOpen ? (
                      <section
                        className="order-report-customer-context"
                        aria-label={orderText(language, "deliveryDetailsSaved")}
                      >
                        <h4>{orderText(language, "deliveryDetailsSaved")}</h4>
                        <dl>
                          <div>
                            <dt>{orderText(language, "customerName")}</dt>
                            <dd>{customerContext.customerName}</dd>
                          </div>
                          <div>
                            <dt>{orderText(language, "contact")}</dt>
                            <dd>{customerContext.contact}</dd>
                          </div>
                          <div>
                            <dt>{orderText(language, "deliveryAddress")}</dt>
                            <dd>{customerContext.deliveryAddress}</dd>
                          </div>
                        </dl>
                      </section>
                    ) : (
                      <p className="order-context-note">
                        {orderText(language, "deliveryDetailsSaved")}
                      </p>
                    )}
                    <label className="order-field">
                      <span>{orderText(language, "transferAmount")}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        required
                        value={amountLak}
                        disabled={reporting}
                        onChange={event => setAmountLak(event.target.value)}
                      />
                    </label>
                    <label className="order-field">
                      <span>{orderText(language, "transferDate")}</span>
                      <input
                        type="datetime-local"
                        required
                        value={transferredAt}
                        disabled={reporting}
                        onChange={event => setTransferredAt(event.target.value)}
                      />
                    </label>
                    <p className="order-report-auto-fill-hint">
                      {orderText(language, "autoFillHint")}
                    </p>
                    <label className="order-field">
                      <span>
                        {orderText(language, "bankReferenceOptional")}
                      </span>
                      <input
                        type="text"
                        maxLength={160}
                        value={transferReference}
                        disabled={reporting}
                        onChange={event =>
                          setTransferReference(event.target.value)
                        }
                      />
                    </label>
                    <label className="order-field">
                      <span>{orderText(language, "transferNote")}</span>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={transferNote}
                        disabled={reporting}
                        onChange={event => setTransferNote(event.target.value)}
                      />
                    </label>
                    <div className="order-field order-slip-field">
                      <label htmlFor="order-slip-file">
                        <ImagePlus size={16} aria-hidden="true" />
                        {orderText(language, "slipImage")}
                      </label>
                      <input
                        ref={slipInputRef}
                        id="order-slip-file"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={reporting}
                        onChange={event => {
                          const file = event.currentTarget.files?.[0] ?? null;
                          setSlipError(null);
                          if (!file) {
                            setSelectedSlip(null);
                            return;
                          }
                          if (
                            !["image/jpeg", "image/png", "image/webp"].includes(
                              file.type
                            )
                          ) {
                            setSelectedSlip(null);
                            setSlipError("slipInvalid");
                            event.currentTarget.value = "";
                          } else if (file.size > maxPaymentSlipBytes) {
                            setSelectedSlip(null);
                            setSlipError("slipTooLarge");
                            event.currentTarget.value = "";
                          } else if (file.size <= 0) {
                            setSelectedSlip(null);
                            setSlipError("slipInvalid");
                            event.currentTarget.value = "";
                          } else {
                            setSelectedSlip(file);
                          }
                        }}
                      />
                      <small>{orderText(language, "slipHint")}</small>
                      {slipPreviewUrl && selectedSlip && (
                        <div className="order-slip-preview">
                          <img
                            src={slipPreviewUrl}
                            alt={orderText(language, "slipPreview")}
                          />
                          <button
                            type="button"
                            className="button button-outline"
                            disabled={reporting}
                            onClick={() => {
                              setSelectedSlip(null);
                              setSlipError(null);
                              if (slipInputRef.current)
                                slipInputRef.current.value = "";
                            }}
                          >
                            <X size={15} />
                            {orderText(language, "removeSlip")}
                          </button>
                        </div>
                      )}
                      {slipError && (
                        <span
                          className="order-error order-slip-error"
                          role="alert"
                        >
                          {orderText(language, slipError)}
                        </span>
                      )}
                    </div>
                    <p className="order-report-warning">
                      {orderText(language, "manualVerificationWarning")}
                    </p>
                    <button
                      className="button button-orange"
                      type="submit"
                      disabled={reporting}
                    >
                      {reporting && <Loader2 size={16} className="spin" />}
                      {reporting
                        ? orderText(language, "sendingReport")
                        : orderText(language, "confirmTransfer")}
                    </button>
                  </form>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
      {order && (
        <OrderReceipt
          open={receiptOpen}
          order={order}
          purpose={receiptPurpose}
          onClose={() => setReceiptOpen(false)}
          onTrack={() => setReceiptOpen(false)}
          onReportTransfer={
            canReport && !reporting
              ? () => {
                  setReceiptOpen(false);
                  setReportOpen(true);
                }
              : undefined
          }
        />
      )}
    </section>
  );
}
