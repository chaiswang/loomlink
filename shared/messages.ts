import { translate, type Language } from "./i18n";
import {
  products,
  productText,
  unitPrice,
  tierIndex,
  cartTotal,
  formatNumber,
  normalizeQuantity,
  type Product,
  type CartItem,
  type ServicePackage,
} from "./shop";

export function orderMessage(
  language: Language,
  cart: CartItem[],
  catalog: Product[] = products
) {
  const t = (
    key: Parameters<typeof translate>[1],
    params?: Record<string, string | number>
  ) => translate(language, key, params);
  return [
    t("orderIntro"),
    "",
    ...cart.flatMap(item => {
      const p = catalog.find(p => p.id === item.productId);
      if (!p) return [];
      const quantity = normalizeQuantity(item.quantity);
      const price = unitPrice(p, quantity);
      return [
        t("orderLine", {
          name: productText(p, "name", language),
          quantity,
          tier: t(tierIndex(quantity) ? "wholesale" : "retail"),
          price: formatNumber(price),
          subtotal: formatNumber(price * quantity),
        }),
      ];
    }),
    "",
    t("orderTotal", { total: formatNumber(cartTotal(cart, catalog)) }),
    t("shippingSeparate"),
    "",
    t("orderEnd"),
  ].join("\n");
}
export function bookingMessage(language: Language, service: ServicePackage) {
  return translate(language, "bookingMessage", {
    package: translate(language, service.name),
    price: formatNumber(service.price),
  });
}
