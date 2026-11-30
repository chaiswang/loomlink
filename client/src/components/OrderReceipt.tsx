import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clipboard,
  ImagePlus,
  Info,
  Share2,
} from "lucide-react";
import type { Language } from "@shared/i18n";
import type { PublicOrder } from "@shared/orders";
import { money } from "@shared/shop";
import { orderText } from "@shared/orderText";
import { useLanguage } from "../contexts/LanguageContext";
import { Modal } from "./ShopUI";

export type OrderReceiptPurpose = "order" | "payment";

type OrderReceiptProps = {
  open: boolean;
  order: PublicOrder;
  purpose: OrderReceiptPurpose;
  onClose: () => void;
  onTrack?: () => void;
  onReportTransfer?: () => void;
};

function localeFor(language: Language): string {
  return { lo: "lo-LA", th: "th-TH", en: "en-US", vi: "vi-VN" }[language];
}

function formatDate(language: Language, value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeFor(language), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function buildOrderReceiptSummary(
  order: PublicOrder,
  language: Language
): string {
  const rows = (order.items ?? []).map(item => {
    const name = item.names[language];
    return `• ${name} × ${item.quantity} · ${orderText(language, "unitPrice")}: ${money(item.unitPriceLak, "LAK")} · ${orderText(language, "lineTotal")}: ${money(item.lineTotalLak, "LAK")}`;
  });
  return [
    `${orderText(language, "orderReference")}: ${order.reference}`,
    orderText(language, "orderSummary"),
    ...rows,
    `${orderText(language, "itemCount")}: ${new Intl.NumberFormat(localeFor(language)).format(order.itemCount)}`,
    `${orderText(language, "productSubtotal")}: ${money(order.subtotalLak, "LAK")}`,
    `${orderText(language, "shippingAmount")}: ${order.shippingLak === null ? orderText(language, "shippingNotSet") : money(order.shippingLak, "LAK")}`,
    `${orderText(language, "paymentState")}: ${orderText(language, order.paymentState)}`,
    `${orderText(language, "fulfillmentState")}: ${orderText(language, order.fulfillmentState)}`,
    `${orderText(language, "createdAt")}: ${formatDate(language, order.createdAt)}`,
    `${orderText(language, "updatedAt")}: ${formatDate(language, order.updatedAt)}`,
  ].join("\n");
}

export default function OrderReceipt({
  open,
  order,
  purpose,
  onClose,
  onTrack,
  onReportTransfer,
}: OrderReceiptProps) {
  const { language } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const summaryRef = useRef<HTMLTextAreaElement>(null);
  const summary = buildOrderReceiptSummary(order, language);
  const rejected = order.paymentState === "rejected";
  const canReport = order.paymentState === "unpaid" || rejected;
  const paymentNote = rejected
    ? orderText(language, "paymentRejectedNote")
    : order.paymentState === "verified"
      ? orderText(language, "paymentVerifiedNote")
      : orderText(language, "paymentReportPending");

  async function shareSummary() {
    setCopied(false);
    setSummaryVisible(false);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: orderText(
            language,
            purpose === "payment" ? "paymentReceiptTitle" : "receiptTitle"
          ),
          text: summary,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
      }
    }
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setSummaryVisible(true);
      window.setTimeout(() => {
        summaryRef.current?.focus();
        summaryRef.current?.select();
      }, 0);
    }
  }

  const title = orderText(
    language,
    rejected
      ? "paymentRejectedTitle"
      : purpose === "payment"
        ? "paymentReceiptTitle"
        : "receiptTitle"
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={
        purpose === "payment" || rejected
          ? paymentNote
          : orderText(language, "referenceCapabilityWarning")
      }
    >
      <div className="order-checkout-content order-receipt">
        <span className="order-receipt-icon" aria-hidden="true">
          {rejected ? <AlertCircle size={28} /> : <Check size={28} />}
        </span>
        <h3>{title}</h3>
        {(purpose === "payment" || rejected) && (
          <p className="order-receipt-status" role="status">
            {paymentNote}
          </p>
        )}
        <p className="order-save-reminder">
          <Info size={18} aria-hidden="true" />
          {orderText(language, "saveOrderReminder")}
        </p>
        <p className="order-reference-label">
          {orderText(language, "orderReference")}
        </p>
        <div
          className="order-reference-value"
          aria-label={orderText(language, "orderReference")}
        >
          <code>{order.reference}</code>
        </div>
        <section
          className="order-summary-block order-receipt-summary"
          aria-label={orderText(language, "orderSummary")}
        >
          <h3>{orderText(language, "orderSummary")}</h3>
          {order.items && order.items.length > 0 && (
            <ul className="order-receipt-items">
              {order.items.map((item, index) => (
                <li key={`${item.productId}-${index}`}>
                  <span className="order-receipt-item-name">
                    {item.names[language]} <small>× {item.quantity}</small>
                  </span>
                  <span className="order-receipt-prices">
                    <small>
                      {orderText(language, "unitPrice")}:{" "}
                      {money(item.unitPriceLak, "LAK")}
                    </small>
                    <strong>
                      {orderText(language, "lineTotal")}:{" "}
                      {money(item.lineTotalLak, "LAK")}
                    </strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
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
              <dd>{money(order.subtotalLak, "LAK")}</dd>
            </div>
            <div>
              <dt>{orderText(language, "shippingAmount")}</dt>
              <dd>
                {order.shippingLak === null
                  ? orderText(language, "shippingNotSet")
                  : money(order.shippingLak, "LAK")}
              </dd>
            </div>
            <div>
              <dt>{orderText(language, "paymentState")}</dt>
              <dd className={`order-status-pill is-${order.paymentState}`}>
                {orderText(language, order.paymentState)}
              </dd>
            </div>
            <div>
              <dt>{orderText(language, "fulfillmentState")}</dt>
              <dd className="order-status-pill is-fulfillment">
                {orderText(language, order.fulfillmentState)}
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
        <p className="order-privacy-warning">
          <Info size={17} aria-hidden="true" />
          {orderText(language, "referenceCapabilityWarning")}
        </p>
        <p className="order-share-hint">
          {orderText(language, "shareReceiptHint")}
        </p>
        {summaryVisible && (
          <label className="order-share-summary">
            <span className="sr-only">
              {orderText(language, "shareReceipt")}
            </span>
            <textarea
              ref={summaryRef}
              readOnly
              rows={7}
              value={summary}
              onFocus={event => event.currentTarget.select()}
            />
          </label>
        )}
        <div className="order-receipt-actions">
          {onReportTransfer && canReport && (
            <button
              className="button button-orange"
              type="button"
              onClick={onReportTransfer}
            >
              <ImagePlus size={17} />
              {orderText(
                language,
                rejected ? "uploadNewSlip" : "reportTransfer"
              )}
              <ArrowRight size={17} />
            </button>
          )}
          <button
            className="button button-outline"
            type="button"
            onClick={() => void shareSummary()}
          >
            {copied ? <Clipboard size={16} /> : <Share2 size={16} />}
            {copied
              ? orderText(language, "copied")
              : orderText(language, "shareReceipt")}
          </button>
          {onTrack && (
            <button
              className="button button-outline"
              type="button"
              onClick={onTrack}
            >
              {orderText(language, "trackOrder")}
              <ArrowRight size={17} />
            </button>
          )}
          <button
            className="button button-outline"
            type="button"
            onClick={onClose}
          >
            {orderText(language, "close")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
