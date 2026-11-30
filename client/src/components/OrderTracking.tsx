import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  Clipboard,
  Loader2,
  PackageCheck,
  Search,
  Truck,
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
import {
  getPublicOrder,
  isDefinitiveOrderRejection,
  loadLastOrderReference,
  OrderApiError,
  reportOrderPayment,
} from "../lib/orderApi";

type OrderTrackingProps = {
  navigationRequest?: {
    reference: string;
    openPaymentReport: boolean;
    nonce: number;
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
  const [reloadToken, setReloadToken] = useState(0);
  const [formError, setFormError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reportNeedsReconciliation, setReportNeedsReconciliation] =
    useState(false);
  const [reportError, setReportError] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [amountLak, setAmountLak] = useState("");
  const [transferredAt, setTransferredAt] = useState("");
  const [transferReference, setTransferReference] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [copied, setCopied] = useState(false);

  const queryKey = ["public-order", lookup, reloadToken] as const;
  const query = useQuery({
    queryKey,
    enabled: !!lookup,
    retry: false,
    queryFn: async () => {
      if (!lookup) throw new Error("Missing order reference");
      return (await getPublicOrder(lookup)).order;
    },
  });

  function clearReportFields() {
    setAmountLak("");
    setTransferredAt("");
    setTransferReference("");
    setTransferNote("");
  }

  function resetReportState() {
    setReportOpen(false);
    setReporting(false);
    setReconciling(false);
    setReportNeedsReconciliation(false);
    setReportError(false);
    setReportSuccess(false);
    clearReportFields();
  }

  function changeOrderLookup(reference: string) {
    if (reference !== currentLookupRef.current) resetReportState();
    currentLookupRef.current = reference;
    setLookup(reference);
  }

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
        setReportSuccess(refreshed.order.paymentState === "reported");
        if (alreadyReceived) {
          setReportOpen(false);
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
    const sameLookup = normalized === currentLookupRef.current;
    if (!sameLookup) changeOrderLookup(normalized);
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

  function lookupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    const date = new Date(transferredAt);
    if (!Number.isFinite(date.getTime())) {
      setReportError(true);
      return;
    }
    const payload: ReportPaymentInput = {
      amountLak: Number(amountLak),
      transferredAt: date.toISOString(),
      reference: transferReference.trim(),
      note: transferNote.trim() || undefined,
    };
    setReporting(true);
    setReportError(false);
    setReportSuccess(false);
    const reportReference = order.reference;
    try {
      const response = await reportOrderPayment(reportReference, payload);
      queryClient.setQueryData(queryKey, response.order);
      if (currentLookupRef.current === reportReference) {
        setReportOpen(false);
        setReportSuccess(true);
        clearReportFields();
      }
    } catch (error) {
      if (currentLookupRef.current === reportReference) setReportError(true);
      if (
        !isDefinitiveOrderRejection(error) ||
        (error instanceof OrderApiError && error.status === 409)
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
              disabled={query.isFetching}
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
          {order && !query.isFetching && (
            <div className="order-tracking-result">
              <div className="order-private-reference">
                <div>
                  <span>{orderText(language, "orderReference")}</span>
                  <strong>{order.reference}</strong>
                </div>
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
              {reportSuccess && (
                <p className="order-status-notice">
                  {orderText(language, "reportSent")}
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
                    disabled={!canReport}
                    onClick={() => setReportOpen(value => !value)}
                  >
                    {orderText(language, "reportTransfer")}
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
                {reportOpen && canReport && (
                  <form
                    className="order-report-form"
                    onSubmit={event => void submitReport(event)}
                  >
                    <label className="order-field">
                      <span>{orderText(language, "transferAmount")}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        required
                        value={amountLak}
                        onChange={event => setAmountLak(event.target.value)}
                      />
                    </label>
                    <label className="order-field">
                      <span>{orderText(language, "transferDate")}</span>
                      <input
                        type="datetime-local"
                        required
                        value={transferredAt}
                        onChange={event => setTransferredAt(event.target.value)}
                      />
                    </label>
                    <label className="order-field">
                      <span>{orderText(language, "transferReference")}</span>
                      <input
                        type="text"
                        maxLength={160}
                        required
                        value={transferReference}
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
                        onChange={event => setTransferNote(event.target.value)}
                      />
                    </label>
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
                        : orderText(language, "sendReport")}
                    </button>
                  </form>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
