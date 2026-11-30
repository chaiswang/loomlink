import type { TranslationKey } from "./i18n-en";
import { translate, type Language } from "./i18n";

export type Category = "men" | "women" | "streetwear";
export type Product = {
  id: string;
  title: TranslationKey;
  description: TranslationKey;
  category: Category;
  image: string;
  prices: [number, number, number, number];
  bestSeller: boolean;
  newArrival?: boolean;
  color: string;
  localized?: {
    names: Record<Language, string>;
    descriptions: Record<Language, string>;
  };
};
export function productText(
  product: Product,
  field: "name" | "description",
  language: Language
) {
  const text =
    field === "name"
      ? product.localized?.names
      : product.localized?.descriptions;
  return (
    text?.[language] ||
    text?.en ||
    translate(language, field === "name" ? product.title : product.description)
  );
}
export const HERO_IMAGE =
  "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-1.webp";
export const products: Product[] = [
  {
    id: "linen",
    title: "pLinen",
    description: "dLinen",
    category: "women",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-2.webp",
    prices: [245000, 225000, 210000, 195000],
    bestSeller: true,
    color: "#ded6c6",
  },
  {
    id: "overshirt",
    title: "pOvershirt",
    description: "dOvershirt",
    category: "men",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-3.webp",
    prices: [185000, 170000, 160000, 145000],
    bestSeller: true,
    color: "#273657",
  },
  {
    id: "hoodie",
    title: "pHoodie",
    description: "dHoodie",
    category: "streetwear",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-4.webp",
    prices: [220000, 200000, 185000, 170000],
    bestSeller: false,
    newArrival: true,
    color: "#c07442",
  },
  {
    id: "denim",
    title: "pDenim",
    description: "dDenim",
    category: "women",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-5.webp",
    prices: [205000, 185000, 175000, 160000],
    bestSeller: true,
    color: "#9eb4c5",
  },
  {
    id: "tee",
    title: "pTee",
    description: "dTee",
    category: "men",
    image: "/manus-storage/async-images/j5cgyMRy5nA7q5eTDSM9ZB/image-1.webp",
    prices: [95000, 85000, 78000, 70000],
    bestSeller: true,
    color: "#9da993",
  },
  {
    id: "dress",
    title: "pDress",
    description: "dDress",
    category: "women",
    image: "/manus-storage/async-images/j5cgyMRy5nA7q5eTDSM9ZB/image-2.webp",
    prices: [230000, 210000, 195000, 180000],
    bestSeller: false,
    newArrival: true,
    color: "#303033",
  },
  {
    id: "cargo",
    title: "pCargo",
    description: "dCargo",
    category: "streetwear",
    image: "/manus-storage/async-images/j5cgyMRy5nA7q5eTDSM9ZB/image-3.webp",
    prices: [195000, 175000, 165000, 150000],
    bestSeller: false,
    color: "#c5b9a4",
  },
];
export type ServicePackage = {
  id: string;
  name: TranslationKey;
  description: TranslationKey;
  tag: TranslationKey;
  price: number;
  includes: TranslationKey[];
  excludes?: TranslationKey;
};
export const packages: ServicePackage[] = [
  {
    id: "market",
    name: "package1",
    description: "package1Desc",
    tag: "packageTag1",
    price: 6900,
    includes: ["package1Include1", "package1Include2"],
    excludes: "package1Exclude",
  },
  {
    id: "suppliers",
    name: "package2",
    description: "package2Desc",
    tag: "packageTag2",
    price: 6900,
    includes: ["package2Include1", "package2Include2", "package2Include3"],
  },
  {
    id: "oem",
    name: "package3",
    description: "package3Desc",
    tag: "packageTag3",
    price: 16900,
    includes: ["package3Include1", "package3Include2"],
    excludes: "package3Exclude",
  },
];
export type TrackingRecord = {
  id: string;
  weight: number;
  garments: number;
  parcels: number;
  stage: 1 | 2 | 3 | 4;
  rate: number;
  updated: string;
};
export const trackingRecords: TrackingRecord[] = [
  {
    id: "VNLA-1001",
    weight: 18.6,
    garments: 62,
    parcels: 2,
    stage: 3,
    rate: 500000,
    updated: "2026-11-27",
  },
  {
    id: "VNLA-1002",
    weight: 32.4,
    garments: 108,
    parcels: 3,
    stage: 4,
    rate: 500000,
    updated: "2026-11-27",
  },
  {
    id: "VNLA-1003",
    weight: 8.4,
    garments: 28,
    parcels: 1,
    stage: 2,
    rate: 500000,
    updated: "2026-11-27",
  },
];
export type CartItem = { productId: string; quantity: number };
export function normalizeQuantity(q: number) {
  return Number.isFinite(q) ? Math.max(1, Math.min(9999, Math.floor(q))) : 1;
}
export function tierIndex(q: number) {
  return q >= 10 ? 3 : q >= 5 ? 2 : q >= 3 ? 1 : 0;
}
export const tierLabels: TranslationKey[] = [
  "retailRange",
  "tier3",
  "tier5",
  "tier10",
];
export function unitPrice(product: Product, q: number) {
  return product.prices[tierIndex(normalizeQuantity(q))];
}
export function cartTotal(cart: CartItem[], catalog: Product[] = products) {
  return cart.reduce((sum, item) => {
    const p = catalog.find(p => p.id === item.productId);
    return (
      sum +
      (p ? unitPrice(p, item.quantity) * normalizeQuantity(item.quantity) : 0)
    );
  }, 0);
}
export function shippingEstimate(value: number, mode: "weight" | "count") {
  const valid =
    Number.isFinite(value) &&
    value > 0 &&
    (mode === "weight" || Number.isInteger(value));
  const weight = mode === "count" ? value * 0.3 : value;
  return { valid, weight, rate: valid && weight < 50 ? 500000 : null };
}
export const formatNumber = (value: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
export const money = (value: number, currency: "THB" | "LAK" | "VND") =>
  `${formatNumber(value)} ${currency}`;
// Business phone is intentionally unset: never direct customers to an invented WhatsApp account.
export const WHATSAPP_NUMBER: string =
  import.meta.env?.VITE_WHATSAPP_NUMBER || "";
export function whatsAppUrl(message: string, phone = WHATSAPP_NUMBER) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : null;
}
