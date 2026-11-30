import { describe, expect, it } from "vitest";
import { orderText, type OrderTextKey } from "./orderText";
import type { Language } from "./i18n";
import { orderReceiptText } from "./orderReceiptText";
import { orderAdminText } from "../client/src/lib/orderAdminText";

const statusKeys: OrderTextKey[] = [
  "paymentState",
  "fulfillmentState",
  "unpaid",
  "reported",
  "verified",
  "rejected",
  "pending",
  "supplier_ordered",
  "in_transit_vietnam",
  "halfway",
  "arrived_laos",
  "laos_warehouse",
  "local_delivery",
  "delivered",
];

const languages: Language[] = ["lo", "th", "en", "vi"];

describe("order text dictionary", () => {
  it("provides every payment and fulfillment status in all four languages", () => {
    for (const language of languages) {
      for (const key of statusKeys) {
        expect(orderText(language, key).trim().length).toBeGreaterThan(0);
      }
    }
    expect(orderText("lo", "unpaid")).not.toBe(orderText("en", "unpaid"));
    expect(orderText("th", "delivered")).not.toBe(orderText("en", "delivered"));
    expect(orderText("vi", "reported")).not.toBe(orderText("en", "reported"));
  });
  it("provides every receipt, autofill and image-slip label in all four languages", () => {
    const keys = Object.keys(orderReceiptText.en) as OrderTextKey[];
    for (const language of languages) {
      for (const key of keys) {
        expect(orderText(language, key).trim().length).toBeGreaterThan(0);
      }
    }
    expect(orderText("th", "saveOrderReminder")).toContain("แคปหน้าจอ");
    expect(orderText("th", "paymentReceiptTitle")).toBe("ได้รับแจ้งโอนแล้ว");
    expect(orderText("th", "reportTransfer")).toBe("แจ้งการโอนเงิน");
    expect(orderText("th", "uploadNewSlip")).toBe("อัปโหลดสลิปใหม่");
    expect(orderText("th", "paymentRejectedNote")).toContain(
      "ยังไม่ได้ถูกยกเลิก"
    );
    for (const language of languages)
      expect(
        orderAdminText(language, "reviewSlipHint").trim().length
      ).toBeGreaterThan(0);
  });
});
