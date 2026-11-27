import { translate, type Language } from "./i18n";
import {
  products,
  unitPrice,
  tierIndex,
  cartTotal,
  formatNumber,
  type CartItem,
  type ServicePackage,
} from "./shop";
export function orderMessage(language: Language, cart: CartItem[]) {
  const t = (
    key: Parameters<typeof translate>[1],
    params?: Record<string, string | number>
  ) => translate(language, key, params);
  return [
    t("orderIntro"),
    "",
    ...cart.flatMap(item => {
      const p = products.find(p => p.id === item.productId);
      if (!p) return [];
      const price = unitPrice(p, item.quantity);
      return [
        t("orderLine", {
          name: t(p.title),
          quantity: item.quantity,
          tier: t(tierIndex(item.quantity) ? "wholesale" : "retail"),
          price: formatNumber(price),
          subtotal: formatNumber(price * item.quantity),
        }),
      ];
    }),
    "",
    t("orderTotal", { total: formatNumber(cartTotal(cart)) }),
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
