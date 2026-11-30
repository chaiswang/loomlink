import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicOrder } from "../../../shared/orders";
import { LanguageProvider } from "../contexts/LanguageContext";
import OrderReceipt from "./OrderReceipt";
import { buildOrderReceiptSummary } from "./OrderReceipt";
import { orderText } from "../../../shared/orderText";

vi.mock("./ShopUI", async () => {
  const runtime = await import("react");
  return {
    Modal: ({
      open,
      title,
      children,
    }: {
      open: boolean;
      title: string;
      children: React.ReactNode;
    }) =>
      open
        ? runtime.createElement(
            "div",
            { role: "dialog" },
            runtime.createElement("h2", null, title),
            children
          )
        : null,
  };
});

afterEach(() => vi.unstubAllGlobals());

const order: PublicOrder = {
  reference: `LL-${"A".repeat(32)}`,
  paymentState: "reported",
  fulfillmentState: "pending",
  subtotalLak: 250000,
  shippingLak: 75000,
  itemCount: 2,
  createdAt: "2026-11-30T08:00:00.000Z",
  updatedAt: "2026-11-30T08:15:00.000Z",
  events: [],
  items: [
    {
      productId: "product-a",
      names: {
        lo: "ສິນຄ້າ",
        th: "สินค้า",
        en: "Jacket",
        vi: "Áo khoác",
      },
      quantity: 2,
      unitPriceLak: 125000,
      lineTotalLak: 250000,
    },
  ],
};

describe("customer receipt summary helper", () => {
  it("includes public snapshots, unit and line prices, separate shipping, states, and timestamps", () => {
    const summary = buildOrderReceiptSummary(order, "en");
    expect(summary).toContain(order.reference);
    expect(summary).toContain("Jacket × 2");
    expect(summary).toContain("Unit price");
    expect(summary).toContain("Line total");
    expect(summary).toContain("Product subtotal");
    expect(summary).toContain("Shipping amount");
    expect(summary).toContain("Transfer reported · review pending");
    expect(summary).toContain("Order created");
    expect(summary).toContain("Last updated");
    expect(summary).not.toContain("Vientiane");
    expect(summary).not.toContain("0000 0000");
  });

  it("keeps older receipts usable when immutable item snapshots are absent", () => {
    const { items: _items, ...legacyOrder } = order;
    const summary = buildOrderReceiptSummary(legacyOrder, "vi");
    expect(summary).toContain(legacyOrder.reference);
    expect(summary).toContain("Tạm tính sản phẩm");
    expect(summary).toContain("Phí vận chuyển");
    expect(summary).not.toContain("Jacket");
  });

  it("renders a public receipt without customer contact or delivery details", () => {
    vi.stubGlobal("React", React);
    const markup = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(OrderReceipt, {
          open: true,
          order,
          purpose: "order",
          onClose: () => undefined,
        })
      )
    );
    expect(markup).toContain(order.reference);
    expect(markup).toContain("ສິນຄ້າ");
    expect(markup).toContain("ລວມຄ່າສິນຄ້າ");
    expect(markup).not.toContain("Vientiane");
    expect(markup).not.toContain("0000 0000");
  });

  it("offers direct report/upload actions only while unpaid or rejected", () => {
    vi.stubGlobal("React", React);
    for (const paymentState of [
      "unpaid",
      "reported",
      "verified",
      "rejected",
    ] as const) {
      const markup = renderToStaticMarkup(
        React.createElement(
          LanguageProvider,
          null,
          React.createElement(OrderReceipt, {
            open: true,
            order: { ...order, paymentState },
            purpose: "order",
            onClose: () => undefined,
            onReportTransfer: () => undefined,
          })
        )
      );
      if (paymentState === "unpaid")
        expect(markup).toContain(orderText("lo", "reportTransfer"));
      else if (paymentState === "rejected")
        expect(markup).toContain(orderText("lo", "uploadNewSlip"));
      else {
        expect(markup).not.toContain(orderText("lo", "reportTransfer"));
        expect(markup).not.toContain(orderText("lo", "uploadNewSlip"));
      }
    }
  });

  it("updates an open report receipt to rejection and asks for a new slip without claiming payment", () => {
    vi.stubGlobal("React", React);
    const markup = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(OrderReceipt, {
          open: true,
          order: { ...order, paymentState: "rejected" },
          purpose: "payment",
          onClose: () => undefined,
          onReportTransfer: () => undefined,
        })
      )
    );
    expect(markup).toContain(orderText("lo", "paymentRejectedTitle"));
    expect(markup).toContain(orderText("lo", "paymentRejectedNote"));
    expect(markup).toContain(orderText("lo", "uploadNewSlip"));
    expect(markup).not.toContain(orderText("lo", "paymentReportPending"));
    expect(markup).not.toContain(orderText("lo", "paymentVerifiedNote"));
  });
});
