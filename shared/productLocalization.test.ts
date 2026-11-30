import { describe, expect, it } from "vitest";
import { products, productText, cartTotal, type Product } from "./shop";
import { orderMessage } from "./messages";
import { translate, type Language } from "./i18n";
import { adminDictionaries } from "../client/src/lib/adminText";

const product: Product = {
  ...products[0],
  id: "c84807ef-949f-4d10-9e5c-29c8b7063a90",
  title: "products",
  description: "productDetails",
  prices: [100000, 90000, 80000, 70000],
  localized: {
    names: { lo: "ເສື້ອໃໝ່", th: "เสื้อใหม่", en: "New shirt", vi: "Áo mới" },
    descriptions: {
      lo: "ຜ້າຝ້າຍ",
      th: "ผ้าฝ้าย",
      en: "Cotton fabric",
      vi: "Vải cotton",
    },
  },
};
const languages: Language[] = ["lo", "th", "en", "vi"];
describe("database product localization", () => {
  it("shows Admin-entered names and descriptions in every storefront language", () => {
    for (const language of languages) {
      expect(productText(product, "name", language)).toBe(
        product.localized!.names[language]
      );
      expect(productText(product, "description", language)).toBe(
        product.localized!.descriptions[language]
      );
    }
  });
  it("retains legacy seed translations when localized fields are absent", () => {
    for (const language of languages) {
      expect(productText(products[0], "name", language)).toBe(
        translate(language, products[0].title)
      );
      expect(productText(products[0], "description", language)).toBe(
        translate(language, products[0].description)
      );
    }
  });
  it("uses current database names and tier prices in orders rather than static sample data", () => {
    const cart = [{ productId: product.id, quantity: 5 }];
    for (const language of languages) {
      const message = orderMessage(language, cart, [product]);
      expect(message).toContain(product.localized!.names[language]);
      expect(message).toContain("80,000 LAK");
      expect(message).toContain("400,000 LAK");
      expect(message).toContain(translate(language, "shippingSeparate"));
      expect(message).not.toContain("THB");
    }
    expect(cartTotal(cart, [product])).toBe(400000);
  });
  it("does not include hidden or removed IDs not in the current public catalog", () => {
    const message = orderMessage(
      "en",
      [{ productId: product.id, quantity: 5 }],
      []
    );
    expect(message).not.toContain("New shirt");
    expect(message).toContain("0 LAK");
  });
  it("provides a complete non-empty Admin dictionary in all four languages", () => {
    for (const language of languages) {
      expect(Object.keys(adminDictionaries[language]).sort()).toEqual(
        Object.keys(adminDictionaries.en).sort()
      );
      for (const text of Object.values(adminDictionaries[language]))
        expect(text.trim()).not.toBe("");
    }
  });
});
