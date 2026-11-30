import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Clipboard,
  Info,
  Loader2,
  PackageCheck,
} from "lucide-react";
import type { CreateOrderInput, PublicOrder } from "@shared/orders";
import type { Language } from "@shared/i18n";
import {
  cartTotal,
  money,
  productText,
  unitPrice,
  type CartItem,
  type Product,
} from "@shared/shop";
import { Modal } from "./ShopUI";
import { useLanguage } from "../contexts/LanguageContext";
import { orderText } from "@shared/orderText";
import {
  clearPendingOrderRequest,
  createOrder,
  isDefinitiveOrderRejection,
  loadPendingOrderRequest,
  OrderApiError,
  saveLastOrderReference,
  savePendingOrderRequest,
} from "../lib/orderApi";

type OrderCheckoutProps = {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  products: Product[];
  onCreated: (order: PublicOrder) => void;
  onTrack: (reference: string) => void;
};

type PendingState = {
  request: CreateOrderInput | null;
  storageUnavailable: boolean;
};

function initialPendingState(): PendingState {
  try {
    return { request: loadPendingOrderRequest(), storageUnavailable: false };
  } catch {
    return { request: null, storageUnavailable: true };
  }
}

function localeFor(language: Language): string {
  return { lo: "lo-LA", th: "th-TH", en: "en-US", vi: "vi-VN" }[language];
}

export default function OrderCheckout({
  open,
  onClose,
  items,
  products,
  onCreated,
  onTrack,
}: OrderCheckoutProps) {
  const { language } = useLanguage();
  const [pending, setPending] = useState<PendingState>(initialPendingState);
  const [customerName, setCustomerName] = useState(
    () => pending.request?.customerName ?? ""
  );
  const [contact, setContact] = useState(() => pending.request?.contact ?? "");
  const [address, setAddress] = useState(
    () => pending.request?.deliveryAddress ?? ""
  );
  const [note, setNote] = useState(() => pending.request?.customerNote ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [receipt, setReceipt] = useState<PublicOrder | null>(null);
  const [copied, setCopied] = useState(false);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current && receipt) {
      setReceipt(null);
      setErrorText("");
    }
    wasOpen.current = open;
  }, [open, receipt]);

  const requestItems = pending.request?.items ?? items;
  const itemSubtotal = cartTotal(requestItems, products);
  const locked = !!pending.request;
  const canSubmit = requestItems.length > 0 && !submitting && !receipt;

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setErrorText("");
    setSubmitting(true);
    let request: CreateOrderInput | null = pending.request;
    try {
      if (!request) {
        const payload = {
          language,
          customerName: customerName.trim(),
          contact: contact.trim(),
          deliveryAddress: address.trim(),
          customerNote: note.trim() || undefined,
          items: requestItems.map(item => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        } satisfies Omit<CreateOrderInput, "idempotencyKey">;
        request = savePendingOrderRequest(payload);
        setPending({ request, storageUnavailable: false });
      }
      const response = await createOrder(request);
      try {
        clearPendingOrderRequest(request.idempotencyKey);
      } catch {
        // The receipt is still authoritative; retaining the session request is safe to retry idempotently.
      }
      setPending({ request: null, storageUnavailable: false });
      saveLastOrderReference(response.order.reference);
      setReceipt(response.order);
      setCopied(false);
      onCreated(response.order);
    } catch (error) {
      if (
        error instanceof OrderApiError &&
        error.code.startsWith("SESSION_STORAGE_")
      ) {
        setPending({ request: null, storageUnavailable: true });
        setErrorText(orderText(language, "storageUnavailable"));
      } else if (isDefinitiveOrderRejection(error)) {
        if (request) {
          try {
            clearPendingOrderRequest(request.idempotencyKey);
          } catch {
            // The next attempt will reuse the same saved request if storage cannot be cleared.
          }
        }
        setPending({ request: null, storageUnavailable: false });
        setErrorText(orderText(language, "orderRejected"));
      } else {
        setErrorText(orderText(language, "orderError"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function copyReference() {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receipt.reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const title = orderText(language, receipt ? "receiptTitle" : "checkoutTitle");
  const description = orderText(
    language,
    receipt ? "referenceCapabilityWarning" : "checkoutIntro"
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
    >
      {receipt ? (
        <div className="order-checkout-content order-receipt">
          <span className="order-receipt-icon" aria-hidden="true">
            <PackageCheck size={28} />
          </span>
          <h3>{orderText(language, "receiptTitle")}</h3>
          <p className="order-reference-label">
            {orderText(language, "orderReference")}
          </p>
          <div
            className="order-reference-value"
            aria-label={orderText(language, "orderReference")}
          >
            <code>{receipt.reference}</code>
          </div>
          <section
            className="order-summary-block order-receipt-summary"
            aria-label={orderText(language, "orderSummary")}
          >
            <h3>{orderText(language, "orderSummary")}</h3>
            <dl>
              <div>
                <dt>{orderText(language, "itemCount")}</dt>
                <dd>
                  {new Intl.NumberFormat(localeFor(language)).format(
                    receipt.itemCount
                  )}
                </dd>
              </div>
              <div>
                <dt>{orderText(language, "productSubtotal")}</dt>
                <dd>{money(receipt.subtotalLak, "LAK")}</dd>
              </div>
              <div>
                <dt>{orderText(language, "shippingAmount")}</dt>
                <dd>
                  {receipt.shippingLak === null
                    ? orderText(language, "shippingNotSet")
                    : money(receipt.shippingLak, "LAK")}
                </dd>
              </div>
            </dl>
          </section>
          <p className="order-privacy-warning">
            <Info size={17} />
            {orderText(language, "referenceCapabilityWarning")}
          </p>
          <div className="order-receipt-actions">
            <button
              className="button button-outline"
              type="button"
              onClick={() => void copyReference()}
            >
              <Clipboard size={16} />
              {copied
                ? orderText(language, "copied")
                : orderText(language, "copyReference")}
            </button>
            <button
              className="button button-orange"
              type="button"
              onClick={() => onTrack(receipt.reference)}
            >
              {orderText(language, "trackAndReport")}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      ) : (
        <form
          className="order-checkout-content"
          onSubmit={event => void submitOrder(event)}
        >
          {pending.request && (
            <p className="order-notice" role="status">
              <Info size={17} />
              {orderText(language, "pendingRetry")}
            </p>
          )}
          {pending.storageUnavailable && (
            <p className="order-error" role="alert">
              {orderText(language, "storageUnavailable")}
            </p>
          )}
          <div className="order-checkout-columns">
            <div className="order-customer-fields">
              <label className="order-field">
                <span>{orderText(language, "customerName")}</span>
                <input
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={customerName}
                  readOnly={locked}
                  onChange={event => setCustomerName(event.target.value)}
                />
              </label>
              <label className="order-field">
                <span>{orderText(language, "contact")}</span>
                <input
                  autoComplete="tel"
                  required
                  maxLength={120}
                  value={contact}
                  readOnly={locked}
                  onChange={event => setContact(event.target.value)}
                />
              </label>
              <label className="order-field">
                <span>{orderText(language, "deliveryAddress")}</span>
                <textarea
                  autoComplete="street-address"
                  required
                  maxLength={1000}
                  rows={3}
                  value={address}
                  readOnly={locked}
                  onChange={event => setAddress(event.target.value)}
                />
              </label>
              <label className="order-field">
                <span>{orderText(language, "customerNote")}</span>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={note}
                  readOnly={locked}
                  onChange={event => setNote(event.target.value)}
                />
                <small>{orderText(language, "noteHint")}</small>
              </label>
            </div>
            <aside
              className="order-checkout-summary"
              aria-label={orderText(language, "orderSummary")}
            >
              <h3>{orderText(language, "orderSummary")}</h3>
              {requestItems.length ? (
                <ul className="order-item-list">
                  {requestItems.map(item => {
                    const product = products.find(
                      candidate => candidate.id === item.productId
                    );
                    const name = product
                      ? productText(product, "name", language)
                      : item.productId;
                    const lineTotal = product
                      ? unitPrice(product, item.quantity) * item.quantity
                      : null;
                    return (
                      <li key={item.productId}>
                        <span>
                          {name} <small>× {item.quantity}</small>
                        </span>
                        <strong>
                          {lineTotal === null ? "—" : money(lineTotal, "LAK")}
                        </strong>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="order-error">
                  {orderText(language, "cartEmpty")}
                </p>
              )}
              <div className="order-summary-total">
                <span>{orderText(language, "subtotal")}</span>
                <strong>{money(itemSubtotal, "LAK")}</strong>
              </div>
              <div className="order-summary-shipping">
                <span>{orderText(language, "shippingLabel")}</span>
                <strong>{orderText(language, "shippingQuotePending")}</strong>
              </div>
              <p className="order-preview-note">
                {orderText(language, "previewNote")}
              </p>
            </aside>
          </div>
          {errorText && (
            <p className="order-error" role="alert">
              {errorText}
            </p>
          )}
          <div className="order-checkout-footer">
            <button
              className="button button-outline"
              type="button"
              onClick={onClose}
            >
              {orderText(language, "close")}
            </button>
            <button
              className="button button-orange"
              type="submit"
              disabled={!canSubmit || pending.storageUnavailable}
            >
              {submitting ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <PackageCheck size={17} />
              )}
              {submitting
                ? orderText(language, "creatingOrder")
                : locked
                  ? orderText(language, "retryOrder")
                  : orderText(language, "createOrder")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
