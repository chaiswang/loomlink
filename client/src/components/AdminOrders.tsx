import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import type { Language } from "@shared/i18n";
import {
  fulfillmentStates,
  nextFulfillmentState,
  paymentStates,
  type AccountRole,
  type AdminOrder,
  type OrderEvent,
  type FulfillmentState,
  type PaymentState,
} from "@shared/orders";
import { money } from "@shared/shop";
import {
  AdminApiError,
  fetchAdminOrder,
  fetchAdminOrders,
  reviewAdminPayment,
  updateAdminFulfillment,
  updateAdminShipping,
} from "../lib/adminApi";
import { orderAdminText as t, orderStateText } from "../lib/orderAdminText";
import AdminPaymentSlip from "./AdminPaymentSlip";

type Props = {
  language: Language;
  role: AccountRole;
  canManage?: boolean;
  queryScope?: string | number;
};
type Decision = "verified" | "rejected";

const labelFor = (language: Language, state: string | null) =>
  state ? orderStateText(language, state) : "—";
const dateFor = (language: Language, value: string | null | undefined) =>
  value
    ? new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
const eventText = (language: Language, kind: OrderEvent["kind"]) =>
  t(
    language,
    kind === "created"
      ? "createdEvent"
      : kind === "payment"
        ? "paymentEvent"
        : kind === "fulfillment"
          ? "fulfillmentEvent"
          : "shippingEvent"
  );

export default function AdminOrders({
  language,
  role,
  canManage,
  queryScope = "legacy",
}: Props) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [payment, setPayment] = useState<PaymentState | "">("");
  const [fulfillment, setFulfillment] = useState<FulfillmentState | "">("");
  const [page, setPage] = useState(1);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [paymentNote, setPaymentNote] = useState("");
  const [fulfillmentNote, setFulfillmentNote] = useState("");
  const [shippingValue, setShippingValue] = useState("");
  const [shippingNote, setShippingNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const queue = useQuery({
    queryKey: ["admin-orders", queryScope, search, payment, fulfillment, page],
    queryFn: () => fetchAdminOrders({ search, payment, fulfillment, page }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const detail = useQuery({
    queryKey: ["admin-order", orderId, queryScope],
    queryFn: () => fetchAdminOrder(orderId!).then(result => result.order),
    enabled: Boolean(orderId),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const order = detail.data;

  useEffect(() => {
    setShippingValue(
      order?.shippingLak === null || order?.shippingLak === undefined
        ? ""
        : String(order.shippingLak)
    );
  }, [order?.id, order?.shippingLak, order?.updatedAt]);

  function updateFilter<T>(setter: (value: T) => void, value: T) {
    setPage(1);
    setter(value);
  }

  async function refreshAll() {
    setActionError(null);
    await Promise.all([
      queue.refetch(),
      orderId ? detail.refetch() : Promise.resolve(),
    ]);
  }

  async function refreshAfterConflict(message = t(language, "stale")) {
    setActionError(message);
    setDecision(null);
    setPaymentNote("");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
      orderId
        ? queryClient.invalidateQueries({ queryKey: ["admin-order", orderId] })
        : Promise.resolve(),
    ]);
    await Promise.all([
      queue.refetch(),
      orderId ? detail.refetch() : Promise.resolve(),
    ]);
  }

  async function reportAction<T>(
    action: () => Promise<T>,
    successMessage?: string
  ) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
        orderId
          ? queryClient.invalidateQueries({
              queryKey: ["admin-order", orderId],
            })
          : Promise.resolve(),
      ]);
      if (successMessage) toast.success(successMessage);
      return true;
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 409) {
        await refreshAfterConflict(
          error.code === "PAYMENT_AMOUNT_MISMATCH"
            ? t(language, "paymentAmountMismatch")
            : t(language, "stale")
        );
      } else {
        setActionError(t(language, "mutationError"));
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function savePaymentDecision() {
    if (!canManageOrders || !order || !decision || !paymentNote.trim()) return;
    const selectedDecision = decision;
    const note = paymentNote.trim();
    const saved = await reportAction(
      () => reviewAdminPayment(order.id, selectedDecision, note),
      t(language, selectedDecision)
    );
    if (saved) {
      setDecision(null);
      setPaymentNote("");
    }
  }

  async function advanceFulfillment() {
    if (!canManageOrders || !order || order.paymentState !== "verified") return;
    const next = nextFulfillmentState(order.fulfillmentState);
    if (!next) return;
    const note = fulfillmentNote.trim();
    const saved = await reportAction(
      () => updateAdminFulfillment(order.id, next, note || undefined),
      orderStateText(language, next)
    );
    if (saved) setFulfillmentNote("");
  }

  async function saveShipping() {
    if (!canManageOrders || !order) return;
    const trimmed = shippingValue.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    if (parsed !== null && (!Number.isSafeInteger(parsed) || parsed < 0)) {
      setActionError(t(language, "mutationError"));
      return;
    }
    const saved = await reportAction(
      () =>
        updateAdminShipping(order.id, parsed, shippingNote.trim() || undefined),
      t(language, "saveShipping")
    );
    if (saved) setShippingNote("");
  }

  const orders = queue.data?.orders ?? [];
  const canManageOrders = canManage ?? (role === "admin" || role === "staff");
  return (
    <section className="oa-root" aria-label={t(language, "orderQueue")}>
      <div
        className="oa-summary"
        aria-label={t(language, "verifiedProductSales")}
      >
        <div className="oa-summary-item">
          <span>{t(language, "totalOrders")}</span>
          <strong>{queue.data?.sales.totalOrders ?? "—"}</strong>
        </div>
        <div className="oa-summary-item">
          <span>{t(language, "verifiedOrders")}</span>
          <strong>{queue.data?.sales.verifiedOrders ?? "—"}</strong>
        </div>
        <div className="oa-summary-item oa-summary-emphasis">
          <span>{t(language, "verifiedProductSales")}</span>
          <strong>
            {queue.data
              ? money(queue.data.sales.verifiedProductSalesLak, "LAK")
              : "—"}
          </strong>
        </div>
        <div className="oa-summary-item">
          <span>{t(language, "quotedShipping")}</span>
          <strong>
            {queue.data
              ? money(queue.data.sales.quotedShippingLak, "LAK")
              : "—"}
          </strong>
        </div>
      </div>
      <p className="oa-summary-note">{t(language, "shippingSalesNote")}</p>

      <div className="oa-workspace">
        <section
          className="admin-panel oa-queue"
          aria-label={t(language, "orderQueue")}
        >
          <div className="oa-queue-heading">
            <div>
              <h2>{t(language, "orderQueue")}</h2>
              <small>
                {queue.data?.sales.totalOrders ?? "—"} {t(language, "orders")}
              </small>
            </div>
            <button
              className="admin-icon-button"
              aria-label={t(language, "refresh")}
              disabled={queue.isFetching || busy}
              onClick={() => void refreshAll()}
            >
              <RefreshCw
                size={17}
                className={queue.isFetching ? "admin-spinner" : ""}
              />
            </button>
          </div>
          <label className="oa-search">
            <Search size={17} />
            <input
              type="search"
              placeholder={t(language, "searchOrders")}
              aria-label={t(language, "searchOrders")}
              value={search}
              onChange={event => updateFilter(setSearch, event.target.value)}
            />
          </label>
          <div className="oa-filters">
            <label>
              <span>{t(language, "payment")}</span>
              <select
                value={payment}
                aria-label={t(language, "payment")}
                onChange={event =>
                  updateFilter(
                    setPayment,
                    event.target.value as PaymentState | ""
                  )
                }
              >
                <option value="">{t(language, "allPayment")}</option>
                {paymentStates.map(state => (
                  <option key={state} value={state}>
                    {orderStateText(language, state)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t(language, "fulfillment")}</span>
              <select
                value={fulfillment}
                aria-label={t(language, "fulfillment")}
                onChange={event =>
                  updateFilter(
                    setFulfillment,
                    event.target.value as FulfillmentState | ""
                  )
                }
              >
                <option value="">{t(language, "allFulfillment")}</option>
                {fulfillmentStates.map(state => (
                  <option key={state} value={state}>
                    {orderStateText(language, state)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {queue.isPending ? (
            <p className="oa-message" role="status">
              {t(language, "loading")}
            </p>
          ) : queue.isError ? (
            <div className="admin-error" role="alert">
              <p>{t(language, "orderError")}</p>
              <button
                className="admin-text-action"
                onClick={() => void queue.refetch()}
              >
                {t(language, "retry")}
              </button>
            </div>
          ) : !orders.length ? (
            <p className="oa-message">{t(language, "noOrders")}</p>
          ) : (
            <div className="oa-order-list">
              {orders.map(row => (
                <button
                  type="button"
                  className={`oa-order-row ${orderId === row.id ? "selected" : ""}`}
                  key={row.id}
                  aria-current={orderId === row.id ? "true" : undefined}
                  disabled={busy}
                  onClick={() => {
                    if (row.id !== orderId) {
                      setPaymentNote("");
                      setFulfillmentNote("");
                      setShippingNote("");
                    }
                    setOrderId(row.id);
                    setDecision(null);
                    setActionError(null);
                  }}
                >
                  <span className="oa-order-row-top">
                    <strong>{row.reference}</strong>
                    <small>{dateFor(language, row.createdAt)}</small>
                  </span>
                  <span className="oa-order-row-statuses">
                    <span className={`oa-state oa-payment-${row.paymentState}`}>
                      {orderStateText(language, row.paymentState)}
                    </span>
                    <span className="oa-state">
                      {orderStateText(language, row.fulfillmentState)}
                    </span>
                  </span>
                  <span className="oa-order-row-bottom">
                    <span>
                      {row.itemCount} {t(language, "items")}
                    </span>
                    <b>{money(row.subtotalLak, "LAK")}</b>
                  </span>
                </button>
              ))}
            </div>
          )}
          <nav className="oa-pagination" aria-label={t(language, "page")}>
            <button
              className="button button-outline"
              disabled={page <= 1 || queue.isFetching}
              onClick={() => setPage(current => Math.max(1, current - 1))}
            >
              <ChevronLeft size={16} />
              {t(language, "previous")}
            </button>
            <span>
              {t(language, "page")} {queue.data?.page ?? page}
            </span>
            <button
              className="button button-outline"
              disabled={!queue.data?.hasMore || queue.isFetching}
              onClick={() => setPage(current => current + 1)}
            >
              {t(language, "nextPage")}
              <ChevronRight size={16} />
            </button>
          </nav>
        </section>

        <section
          className="admin-panel oa-detail"
          aria-label={t(language, "orderDetails")}
        >
          {!orderId ? (
            <div className="oa-empty-detail">
              <h2>{t(language, "orderDetails")}</h2>
              <p>{t(language, "selectOrder")}</p>
            </div>
          ) : detail.isPending ? (
            <p className="oa-message" role="status">
              {t(language, "loading")}
            </p>
          ) : detail.isError || !order ? (
            <div className="oa-detail-body">
              <div className="admin-error" role="alert">
                <p>{t(language, "detailError")}</p>
                <button
                  className="admin-text-action"
                  onClick={() => void detail.refetch()}
                >
                  {t(language, "retry")}
                </button>
              </div>
            </div>
          ) : (
            <>
              <header className="oa-detail-heading">
                <div>
                  <span className="eyebrow">
                    {t(language, "orderReference")}
                  </span>
                  <h2>{order.reference}</h2>
                </div>
                <span className="oa-detail-time">
                  {t(language, "createdAt")}:{" "}
                  {dateFor(language, order.createdAt)}
                </span>
              </header>
              <div className="oa-detail-body">
                {actionError && (
                  <div className="admin-error" role="alert">
                    <AlertCircle size={17} />
                    {actionError}
                  </div>
                )}
                <section className="oa-section">
                  <h3>{t(language, "customer")}</h3>
                  <dl className="oa-info-grid">
                    <div>
                      <dt>{t(language, "customerName")}</dt>
                      <dd>{order.customerName}</dd>
                    </div>
                    <div>
                      <dt>{t(language, "contact")}</dt>
                      <dd>{order.contact}</dd>
                    </div>
                    <div className="oa-info-wide">
                      <dt>{t(language, "deliveryAddress")}</dt>
                      <dd>{order.deliveryAddress}</dd>
                    </div>
                    {order.customerNote && (
                      <div className="oa-info-wide">
                        <dt>{t(language, "customerNote")}</dt>
                        <dd>{order.customerNote}</dd>
                      </div>
                    )}
                  </dl>
                </section>
                <section className="oa-section">
                  <h3>{t(language, "items")}</h3>
                  <div className="oa-table-wrap">
                    <table className="oa-items-table">
                      <thead>
                        <tr>
                          <th>{t(language, "item")}</th>
                          <th>{t(language, "quantity")}</th>
                          <th>{t(language, "unitPrice")}</th>
                          <th>{t(language, "lineTotal")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.items.map((item, index) => (
                          <tr key={`${item.productId}-${index}`}>
                            <td>{item.names[language]}</td>
                            <td>{item.quantity}</td>
                            <td>{money(item.unitPriceLak, "LAK")}</td>
                            <td>{money(item.lineTotalLak, "LAK")}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th colSpan={3}>{t(language, "subtotal")}</th>
                          <td>{money(order.subtotalLak, "LAK")}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
                <section className="oa-section">
                  <h3>{t(language, "transferReport")}</h3>
                  <p className="oa-inline-note">
                    {t(language, "reviewSlipHint")}
                  </p>
                  {order.paymentReport ? (
                    <dl className="oa-info-grid oa-report-grid">
                      <div>
                        <dt>{t(language, "transferAmount")}</dt>
                        <dd>{money(order.paymentReport.amountLak, "LAK")}</dd>
                      </div>
                      <div>
                        <dt>{t(language, "transferredAt")}</dt>
                        <dd>
                          {dateFor(language, order.paymentReport.transferredAt)}
                        </dd>
                      </div>
                      <div>
                        <dt>{t(language, "transferReference")}</dt>
                        <dd>{order.paymentReport.reference || "—"}</dd>
                      </div>
                      <div>
                        <dt>{t(language, "reportedAt")}</dt>
                        <dd>
                          {dateFor(language, order.paymentReport.reportedAt)}
                        </dd>
                      </div>
                      <div className="oa-info-wide">
                        <dt>{t(language, "transferNote")}</dt>
                        <dd>{order.paymentReport.note || "—"}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="oa-inline-note">
                      {t(language, "noTransfer")}
                    </p>
                  )}
                  {order.paymentReport?.slip ? (
                    <AdminPaymentSlip
                      key={`${order.id}:${order.paymentReport.slip.key}`}
                      orderId={order.id}
                      language={language}
                    />
                  ) : order.paymentReport ? (
                    <p className="oa-inline-note">{t(language, "noSlip")}</p>
                  ) : null}
                  {order.paymentState === "reported" && canManageOrders && (
                    <div className="oa-decision-buttons">
                      <button
                        className="button button-orange"
                        disabled={busy || !canManageOrders}
                        onClick={() => {
                          setDecision("verified");
                          setPaymentNote("");
                        }}
                      >
                        {t(language, "verify")}
                      </button>
                      <button
                        className="button admin-danger"
                        disabled={busy || !canManageOrders}
                        onClick={() => {
                          setDecision("rejected");
                          setPaymentNote("");
                        }}
                      >
                        {t(language, "reject")}
                      </button>
                    </div>
                  )}
                  {decision && (
                    <div
                      className="oa-confirm-panel"
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="oa-decision-title"
                    >
                      <h4 id="oa-decision-title">
                        {t(language, "decisionTitle")}
                      </h4>
                      <p>
                        {t(
                          language,
                          decision === "verified"
                            ? "verifyPrompt"
                            : "rejectPrompt"
                        )}
                      </p>
                      <label className="admin-field">
                        <span>
                          {t(
                            language,
                            decision === "rejected"
                              ? "rejectReason"
                              : "staffNote"
                          )}
                        </span>
                        <textarea
                          required
                          value={paymentNote}
                          disabled={!canManageOrders || busy}
                          onChange={event => setPaymentNote(event.target.value)}
                          rows={3}
                          maxLength={1000}
                        />
                      </label>
                      <div className="oa-decision-buttons">
                        <button
                          className="button button-outline"
                          disabled={busy || !canManageOrders}
                          onClick={() => setDecision(null)}
                        >
                          {t(language, "cancel")}
                        </button>
                        <button
                          className={`button ${decision === "rejected" ? "admin-danger" : "button-orange"}`}
                          disabled={
                            !canManageOrders || busy || !paymentNote.trim()
                          }
                          onClick={() => void savePaymentDecision()}
                        >
                          {busy
                            ? t(language, "saving")
                            : t(
                                language,
                                decision === "verified"
                                  ? "confirmVerify"
                                  : "confirmReject"
                              )}
                        </button>
                      </div>
                    </div>
                  )}
                  {order.paymentState !== "reported" &&
                    order.paymentState !== "verified" && (
                      <p className="oa-inline-note">
                        {t(language, "noReport")}
                      </p>
                    )}
                </section>
                <section className="oa-section">
                  <h3>{t(language, "fulfillmentProgress")}</h3>
                  <div className="oa-current-state">
                    <span>
                      {t(language, "payment")}:{" "}
                      <b>{orderStateText(language, order.paymentState)}</b>
                    </span>
                    <span>
                      {t(language, "fulfillment")}:{" "}
                      <b>{orderStateText(language, order.fulfillmentState)}</b>
                    </span>
                  </div>
                  {order.paymentState !== "verified" ? (
                    <p className="oa-inline-note">
                      {t(language, "requiresVerified")}
                    </p>
                  ) : nextFulfillmentState(order.fulfillmentState) ? (
                    <div className="oa-action-form">
                      <label className="admin-field">
                        <span>{t(language, "fulfillmentNote")}</span>
                        <textarea
                          rows={2}
                          value={fulfillmentNote}
                          disabled={!canManageOrders || busy}
                          maxLength={1000}
                          onChange={event =>
                            setFulfillmentNote(event.target.value)
                          }
                        />
                      </label>
                      <button
                        className="button button-orange"
                        disabled={!canManageOrders || busy}
                        onClick={() => void advanceFulfillment()}
                      >
                        {busy
                          ? t(language, "saving")
                          : `${t(language, "advanceTo")}: ${orderStateText(language, nextFulfillmentState(order.fulfillmentState)!)}`}
                      </button>
                    </div>
                  ) : (
                    <p className="oa-inline-note">
                      {orderStateText(language, "delivered")}
                    </p>
                  )}
                </section>
                <section className="oa-section">
                  <h3>{t(language, "shippingTitle")}</h3>
                  <p className="oa-inline-note">
                    {t(language, "shippingHint")}
                  </p>
                  <div className="oa-action-form">
                    <label className="admin-field">
                      <span>{t(language, "shippingAmount")}</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={shippingValue}
                        disabled={!canManageOrders || busy}
                        onChange={event => setShippingValue(event.target.value)}
                        placeholder={t(language, "noShipping")}
                      />
                    </label>
                    <label className="admin-field">
                      <span>{t(language, "shippingNote")}</span>
                      <textarea
                        rows={2}
                        value={shippingNote}
                        disabled={!canManageOrders || busy}
                        maxLength={1000}
                        onChange={event => setShippingNote(event.target.value)}
                      />
                    </label>
                    <button
                      className="button button-outline"
                      disabled={!canManageOrders || busy}
                      onClick={() => void saveShipping()}
                    >
                      {busy
                        ? t(language, "savingShipping")
                        : t(language, "saveShipping")}
                    </button>
                  </div>
                </section>
                <section className="oa-section oa-event-section">
                  <h3>{t(language, "eventLog")}</h3>
                  {order.events.length ? (
                    <ol className="oa-events">
                      {order.events.map(event => (
                        <li key={event.id}>
                          <div className="oa-event-heading">
                            <strong>{eventText(language, event.kind)}</strong>
                            <time>{dateFor(language, event.createdAt)}</time>
                          </div>
                          <dl>
                            <div>
                              <dt>{t(language, "actor")}</dt>
                              <dd>
                                {event.actorOpenId
                                  ? `${event.actorRole} · ${event.actorOpenId}`
                                  : event.actorRole === "customer"
                                    ? t(language, "customerActor")
                                    : event.actorRole}
                              </dd>
                            </div>
                            <div>
                              <dt>{t(language, "from")}</dt>
                              <dd>{labelFor(language, event.fromState)}</dd>
                            </div>
                            <div>
                              <dt>{t(language, "to")}</dt>
                              <dd>{labelFor(language, event.toState)}</dd>
                            </div>
                            {event.note && (
                              <div className="oa-event-note">
                                <dt>{t(language, "note")}</dt>
                                <dd>{event.note}</dd>
                              </div>
                            )}
                          </dl>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="oa-inline-note">—</p>
                  )}
                </section>
                <p className="oa-updated">
                  {t(language, "updatedAt")}:{" "}
                  {dateFor(language, order.updatedAt)}
                </p>
              </div>
            </>
          )}
        </section>
      </div>
    </section>
  );
}
