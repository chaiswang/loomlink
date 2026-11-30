import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "../drizzle/schema";

const { getDbMock } = vi.hoisted(() => ({ getDbMock: vi.fn() }));
vi.mock("./db", () => ({
  getDb: getDbMock,
  retryRead: (operation: () => Promise<unknown>) => operation(),
}));
import { updateProduct } from "./productRepository";

let row: Product;
let events: string[];
beforeEach(() => {
  events = [];
  row = {
    id: "00000000-0000-4000-8000-000000000001",
    names: { lo: "A", th: "A", en: "A", vi: "A" },
    descriptions: { lo: "B", th: "B", en: "B", vi: "B" },
    category: "women",
    prices: [100, 90, 80, 70],
    imageKey: "products/photo.png",
    color: "#ded6c6",
    bestSeller: false,
    newArrival: false,
    published: false,
    isSample: false,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  let tail = Promise.resolve();
  // This double serializes transactions; .for() marks the required locking read.
  // No identity is granted and no managed database connection is opened.
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => ({
            for: async (mode: string) => {
              events.push(`lock:${mode}`);
              return [{ ...row }];
            },
            then: (resolve: (value: Product[]) => unknown) =>
              Promise.resolve([{ ...row }]).then(resolve),
          }),
        }),
      }),
    }),
    update: () => ({
      set: (patch: Partial<Product>) => ({
        where: async () => {
          events.push("write");
          row = { ...row, ...patch };
        },
      }),
    }),
  };
  getDbMock.mockResolvedValue({
    transaction: async (
      operation: (transaction: typeof tx) => Promise<unknown>
    ) => {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(resolve => {
        release = resolve;
      });
      await previous;
      try {
        return await operation(tx);
      } finally {
        release();
      }
    },
  });
});

describe("serialized product PATCH invariants", () => {
  it("locks the row before writing and rejects clearing the image after a concurrent publish", async () => {
    const results = await Promise.allSettled([
      updateProduct(row.id, { published: true }, "unit-only-admin"),
      updateProduct(row.id, { imageKey: null }, "unit-only-admin"),
    ]);
    expect(results[0].status).toBe("fulfilled");
    expect(results[1]).toMatchObject({
      status: "rejected",
      reason: { code: "PUBLISHED_PRODUCT_REQUIRES_IMAGE" },
    });
    expect(events).toEqual(["lock:update", "write", "lock:update"]);
    expect(row.published).toBe(true);
    expect(row.imageKey).toBe("products/photo.png");
  });
  it("rejects publishing if an earlier transaction removed the draft image", async () => {
    const results = await Promise.allSettled([
      updateProduct(row.id, { imageKey: null }, "unit-only-admin"),
      updateProduct(row.id, { published: true }, "unit-only-admin"),
    ]);
    expect(results[0].status).toBe("fulfilled");
    expect(results[1]).toMatchObject({
      status: "rejected",
      reason: { code: "PUBLISHED_PRODUCT_REQUIRES_IMAGE" },
    });
    expect(row.published).toBe(false);
    expect(row.imageKey).toBeNull();
  });
});
