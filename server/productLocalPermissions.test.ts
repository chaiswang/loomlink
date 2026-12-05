import { beforeEach, describe, expect, it, vi } from "vitest";
const checks = vi.hoisted(() => ({ check: vi.fn(), db: vi.fn() }));
vi.mock("./_core/localAdminAuth", () => ({ isLocalAdminMode: () => true }));
vi.mock("./localAdminRepository", () => ({
  assertLocalPermissionInTransaction: checks.check,
  LocalAdminError: class extends Error {
    constructor(
      public status: number,
      public code: string
    ) {
      super(code);
    }
  },
}));
vi.mock("./db", () => ({
  getDb: checks.db,
  retryRead: (f: () => Promise<unknown>) => f(),
}));
import { LocalAdminError } from "./localAdminRepository";
import {
  createProduct,
  updateProduct,
  softDeleteProduct,
  recordProductImageUpload,
} from "./productRepository";
let tx: {
  insert: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  select: ReturnType<typeof vi.fn>;
};
beforeEach(() => {
  vi.clearAllMocks();
  tx = { insert: vi.fn(), update: vi.fn(), select: vi.fn() };
  checks.db.mockResolvedValue({
    transaction: async (f: (t: typeof tx) => unknown) => f(tx),
  });
  checks.check.mockRejectedValue(new LocalAdminError(403, "PERMISSION_DENIED"));
});
describe("transaction permission revocation", () => {
  it("rechecks every product action inside transaction before reading/writing product rows", async () => {
    const input = {
      names: { lo: "a", th: "a", en: "a", vi: "a" },
      descriptions: { lo: "b", th: "b", en: "b", vi: "b" },
      category: "men" as const,
      prices: [4, 3, 2, 1] as [number, number, number, number],
      imageKey: null,
      color: "#ffffff",
      bestSeller: false,
      newArrival: false,
      published: false,
    };
    await expect(createProduct(input, "actor")).rejects.toMatchObject({
      status: 403,
      code: "PERMISSION_DENIED",
    });
    await expect(
      updateProduct("id", { published: false }, "actor")
    ).rejects.toMatchObject({ status: 403 });
    await expect(softDeleteProduct("id", "actor")).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      recordProductImageUpload({
        key: "products/unit",
        uploaderOpenId: "actor",
        mimeType: "image/png",
        sizeBytes: 4,
        originalFileName: null,
      })
    ).rejects.toMatchObject({ status: 403 });
    expect(checks.check.mock.calls.map(call => call[2])).toEqual([
      "products.create",
      "products.edit",
      "products.delete",
      "products.create",
      "products.edit",
    ]);
    expect(tx.insert).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.select).not.toHaveBeenCalled();
  });
});
