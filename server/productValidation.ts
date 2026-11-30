import type { Language } from "../shared/i18n";
import type { ProductCategory, ProductPriceTiers } from "../drizzle/schema";

export const productLanguages: readonly Language[] = ["lo", "th", "en", "vi"];
export const productCategories: readonly ProductCategory[] = [
  "men",
  "women",
  "streetwear",
];

export class ProductApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string
  ) {
    super(code);
    this.name = "ProductApiError";
  }
}

export type ProductTexts = Record<Language, string>;
export type ProductInput = {
  names: ProductTexts;
  descriptions: ProductTexts;
  category: ProductCategory;
  prices: ProductPriceTiers;
  imageKey: string | null;
  color: string;
  bestSeller: boolean;
  newArrival: boolean;
  published: boolean;
};
export type ProductPatch = Partial<ProductInput>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function invalid(field: string): never {
  throw new ProductApiError(400, `INVALID_${field.toUpperCase()}`);
}

function assertAllowedKeys(input: Record<string, unknown>) {
  const allowed = new Set([
    "names",
    "descriptions",
    "category",
    "prices",
    "imageKey",
    "color",
    "bestSeller",
    "newArrival",
    "published",
  ]);
  if (Object.keys(input).some(key => !allowed.has(key)))
    invalid("product_fields");
}

function parseTexts(
  value: unknown,
  field: "names" | "descriptions"
): ProductTexts {
  if (!isRecord(value)) invalid(field);
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = [...productLanguages].sort();
  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index])
  ) {
    invalid(field);
  }
  const result = {} as ProductTexts;
  for (const language of productLanguages) {
    const text = value[language];
    const maxLength = field === "names" ? 200 : 5_000;
    if (typeof text !== "string" || !text.trim() || text.length > maxLength)
      invalid(field);
    result[language] = text.trim();
  }
  return result;
}

function parseCategory(value: unknown): ProductCategory {
  if (
    typeof value !== "string" ||
    !productCategories.includes(value as ProductCategory)
  ) {
    invalid("category");
  }
  return value as ProductCategory;
}

function parsePrices(value: unknown): ProductPriceTiers {
  if (!Array.isArray(value) || value.length !== 4) invalid("prices");
  if (
    value.some(
      price =>
        !Number.isSafeInteger(price) || price <= 0 || price > 1_000_000_000
    ) ||
    !(value[0] > value[1] && value[1] > value[2] && value[2] > value[3])
  ) {
    invalid("prices");
  }
  return [...value] as ProductPriceTiers;
}

function parseImageKey(value: unknown): string | null {
  if (value === null) return null;
  if (
    typeof value !== "string" ||
    value.length > 255 ||
    !/^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(value) ||
    value.includes("//") ||
    value.split("/").some(segment => segment === "." || segment === "..")
  ) {
    invalid("image_key");
  }
  return value;
}

function parseColor(value: unknown): string {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value))
    invalid("color");
  return value.toLowerCase();
}

function parseBoolean(
  value: unknown,
  field: "bestSeller" | "newArrival" | "published"
) {
  if (typeof value !== "boolean") invalid(field);
  return value;
}

export function parseCreateProduct(value: unknown): ProductInput {
  if (!isRecord(value)) invalid("product");
  assertAllowedKeys(value);
  if (!("names" in value)) invalid("names");
  if (!("descriptions" in value)) invalid("descriptions");
  if (!("category" in value)) invalid("category");
  if (!("prices" in value)) invalid("prices");

  const product: ProductInput = {
    names: parseTexts(value.names, "names"),
    descriptions: parseTexts(value.descriptions, "descriptions"),
    category: parseCategory(value.category),
    prices: parsePrices(value.prices),
    imageKey:
      value.imageKey === undefined ? null : parseImageKey(value.imageKey),
    color: value.color === undefined ? "#ded6c6" : parseColor(value.color),
    bestSeller:
      value.bestSeller === undefined
        ? false
        : parseBoolean(value.bestSeller, "bestSeller"),
    newArrival:
      value.newArrival === undefined
        ? false
        : parseBoolean(value.newArrival, "newArrival"),
    published:
      value.published === undefined
        ? false
        : parseBoolean(value.published, "published"),
  };
  if (product.published && !product.imageKey) {
    throw new ProductApiError(400, "PUBLISHED_PRODUCT_REQUIRES_IMAGE");
  }
  return product;
}

export function parseProductPatch(value: unknown): ProductPatch {
  if (!isRecord(value)) invalid("product");
  assertAllowedKeys(value);
  if (Object.keys(value).length === 0) invalid("product_fields");
  const patch: ProductPatch = {};
  if ("names" in value) patch.names = parseTexts(value.names, "names");
  if ("descriptions" in value)
    patch.descriptions = parseTexts(value.descriptions, "descriptions");
  if ("category" in value) patch.category = parseCategory(value.category);
  if ("prices" in value) patch.prices = parsePrices(value.prices);
  if ("imageKey" in value) patch.imageKey = parseImageKey(value.imageKey);
  if ("color" in value) patch.color = parseColor(value.color);
  if ("bestSeller" in value)
    patch.bestSeller = parseBoolean(value.bestSeller, "bestSeller");
  if ("newArrival" in value)
    patch.newArrival = parseBoolean(value.newArrival, "newArrival");
  if ("published" in value)
    patch.published = parseBoolean(value.published, "published");
  return patch;
}
