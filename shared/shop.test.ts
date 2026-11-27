import { describe, it, expect } from "vitest";
import {
  products,
  packages,
  tierIndex,
  unitPrice,
  cartTotal,
  shippingEstimate,
  normalizeQuantity,
  whatsAppUrl,
  trackingRecords,
} from "./shop";
import { dictionaries, translate } from "./i18n";
import { en, type Language, type TranslationKey } from "./i18n-en";
import { bookingMessage, orderMessage } from "./messages";

describe("quantity based clothing prices", () => {
  it("uses retail for 1–2, then progressively lower 3+, 5+, 10+ LAK prices", () => {
    expect(products).toHaveLength(7);
    for (const p of products) {
      expect(unitPrice(p, 1)).toBe(p.prices[0]);
      expect(unitPrice(p, 2)).toBe(p.prices[0]);
      expect(unitPrice(p, 3)).toBe(p.prices[1]);
      expect(unitPrice(p, 4)).toBe(p.prices[1]);
      expect(unitPrice(p, 5)).toBe(p.prices[2]);
      expect(unitPrice(p, 9)).toBe(p.prices[2]);
      expect(unitPrice(p, 10)).toBe(p.prices[3]);
      expect(unitPrice(p, 20)).toBe(p.prices[3]);
      for (let i = 1; i < 4; i++)
        expect(p.prices[i]).toBeLessThan(p.prices[i - 1]);
    }
  });
  it("sums each product at its own tier without adding shipping or currencies", () => {
    expect(
      cartTotal([
        { productId: "linen", quantity: 3 },
        { productId: "tee", quantity: 10 },
      ])
    ).toBe(3 * 225000 + 10 * 70000);
    expect(cartTotal([{ productId: "linen", quantity: 1 }])).toBe(245000);
    expect(tierIndex(10)).toBe(3);
  });
  it("normalizes invalid and fractional quantities", () => {
    expect(normalizeQuantity(0)).toBe(1);
    expect(normalizeQuantity(NaN)).toBe(1);
    expect(normalizeQuantity(3.7)).toBe(3);
  });
});
describe("shipping rate boundaries", () => {
  it("shows only the supplied under-50kg rate and quotes 50kg+ individually", () => {
    expect(shippingEstimate(49.99, "weight").rate).toBe(500000);
    expect(shippingEstimate(50, "weight").rate).toBeNull();
    expect(shippingEstimate(100, "weight").rate).toBeNull();
  });
  it("calculates count using the disclosed 0.3kg assumption and rejects invalid input", () => {
    expect(shippingEstimate(40, "count").weight).toBe(12);
    expect(shippingEstimate(0, "weight").valid).toBe(false);
    expect(shippingEstimate(-1, "count").valid).toBe(false);
    expect(shippingEstimate(1.5, "count").valid).toBe(false);
    expect(shippingEstimate(Infinity, "weight").valid).toBe(false);
  });
});
describe("complete real-time four-language content", () => {
  const languages: Language[] = ["lo", "th", "en", "vi"];
  it("includes every key in each language with identical message placeholder tokens", () => {
    for (const lang of languages) {
      expect(Object.keys(dictionaries[lang]).sort()).toEqual(
        Object.keys(en).sort()
      );
      for (const key of Object.keys(en) as TranslationKey[]) {
        expect(dictionaries[lang][key].trim().length).toBeGreaterThan(0);
        const tokens = (s: string) => (s.match(/\{\w+\}/g) || []).sort();
        expect(tokens(dictionaries[lang][key])).toEqual(tokens(en[key]));
      }
    }
  });
  it("renders itemized localized checkout with LAK pricing and separate shipping", () => {
    for (const lang of languages) {
      const msg = orderMessage(lang, [
        { productId: "linen", quantity: 3 },
        { productId: "tee", quantity: 10 },
      ]);
      expect(msg).toContain(translate(lang, "pLinen"));
      expect(msg).toContain(translate(lang, "pTee"));
      expect(msg).toContain("225,000 LAK");
      expect(msg).toContain("70,000 LAK");
      expect(msg).toContain("1,375,000 LAK");
      expect(msg).toContain(translate(lang, "shippingSeparate"));
      expect(msg).not.toMatch(/\{\w+\}/);
      expect(msg).not.toContain("THB");
      expect(msg).not.toContain("VND");
    }
  });
  it("retains THB booking prices and package names in the selected language", () => {
    expect(packages.map(p => p.price)).toEqual([6900, 6900, 16900]);
    for (const lang of languages)
      for (const p of packages) {
        const msg = bookingMessage(lang, p);
        expect(msg).toContain(translate(lang, p.name));
        expect(msg).toContain("THB");
        expect(msg).not.toContain("LAK");
        expect(msg).not.toMatch(/\{\w+\}/);
      }
  });
});
describe("WhatsApp and tracking sample configuration", () => {
  it("URL-encodes translated messages only for a configured international phone", () => {
    expect(whatsAppUrl("ສະບາຍດີ + 3 pcs", "+856 20 12345678")).toBe(
      `https://wa.me/8562012345678?text=${encodeURIComponent("ສະບາຍດີ + 3 pcs")}`
    );
    expect(whatsAppUrl("hello", "")).toBeNull();
    expect(whatsAppUrl("hello", "123")).toBeNull();
  });
  it("provides the three required demo records in distinct valid shipment stages", () => {
    expect(trackingRecords.map(r => r.id)).toEqual([
      "VNLA-1001",
      "VNLA-1002",
      "VNLA-1003",
    ]);
    for (const r of trackingRecords) {
      expect(r.stage).toBeGreaterThanOrEqual(1);
      expect(r.stage).toBeLessThanOrEqual(4);
      expect(r.rate).toBe(500000);
      expect(r.weight).toBeLessThan(50);
    }
  });
});
