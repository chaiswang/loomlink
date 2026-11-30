import { describe, expect, it } from "vitest";
import {
  parseCreateProduct,
  parseProductPatch,
  ProductApiError,
} from "./productValidation";

const validProduct = () => ({
  names: {
    lo: "Lao name",
    th: "Thai name",
    en: "English name",
    vi: "Vietnamese name",
  },
  descriptions: {
    lo: "Lao description",
    th: "Thai description",
    en: "English description",
    vi: "Vietnamese description",
  },
  category: "women",
  prices: [245000, 225000, 210000, 195000],
  imageKey: null,
  bestSeller: false,
  newArrival: false,
  published: false,
});

function expectApiError(action: () => unknown, status: number, code: string) {
  try {
    action();
    throw new Error("Expected ProductApiError");
  } catch (error) {
    expect(error).toBeInstanceOf(ProductApiError);
    expect(error).toMatchObject({ status, code });
  }
}

describe("product request validation", () => {
  it("accepts complete localized product data and applies the color default", () => {
    const parsed = parseCreateProduct({ ...validProduct(), color: undefined });
    expect(parsed.color).toBe("#ded6c6");
    expect(parsed.prices).toEqual([245000, 225000, 210000, 195000]);
  });

  it("requires four non-empty language values for both text fields", () => {
    const input = validProduct();
    input.names.en = "  ";
    expectApiError(() => parseCreateProduct(input), 400, "INVALID_NAMES");
  });

  it("requires positive integer LAK price tiers in strict descending order", () => {
    const input = validProduct();
    input.prices = [100, 100, 80, 50];
    expectApiError(() => parseCreateProduct(input), 400, "INVALID_PRICES");
  });

  it("rejects publishing a product without an image", () => {
    expectApiError(
      () => parseCreateProduct({ ...validProduct(), published: true }),
      400,
      "PUBLISHED_PRODUCT_REQUIRES_IMAGE"
    );
  });

  it("allows a safe existing storage key but rejects URL and traversal inputs", () => {
    expect(
      parseProductPatch({ imageKey: "async-images/catalog/photo.webp" })
        .imageKey
    ).toBe("async-images/catalog/photo.webp");
    expectApiError(
      () => parseProductPatch({ imageKey: "https://example.test/photo.webp" }),
      400,
      "INVALID_IMAGE_KEY"
    );
    expectApiError(
      () => parseProductPatch({ imageKey: "products/../outside.png" }),
      400,
      "INVALID_IMAGE_KEY"
    );
  });

  it("only accepts known, non-empty patch fields", () => {
    expect(parseProductPatch({ bestSeller: true })).toEqual({
      bestSeller: true,
    });
    expectApiError(() => parseProductPatch({}), 400, "INVALID_PRODUCT_FIELDS");
    expectApiError(
      () => parseProductPatch({ id: "client-chosen" }),
      400,
      "INVALID_PRODUCT_FIELDS"
    );
  });
});
