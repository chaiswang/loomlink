import { afterEach, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME } from "../../../shared/const";
import { adminApi } from "./adminApi";

afterEach(() => vi.unstubAllGlobals());
describe("Admin API client", () => {
  it("forwards an existing Preview token and custom CSRF header for mutations", async () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => `${COOKIE_NAME}=unit-test-token; Path=/`,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ product: { id: "p1" } }), { status: 201 })
      );
    vi.stubGlobal("fetch", fetchMock);
    await adminApi("/api/admin/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const [, options] = fetchMock.mock.calls[0];
    expect(options.credentials).toBe("include");
    expect(options.headers.get("Authorization")).toBe("Bearer unit-test-token");
    expect(options.headers.get("X-LoomLink-Admin")).toBe("1");
  });
  it("keeps cookie authentication when sessionStorage is blocked and does not invent a token", async () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ products: [] })));
    vi.stubGlobal("fetch", fetchMock);
    await adminApi("/api/admin/products");
    const [, options] = fetchMock.mock.calls[0];
    expect(options.credentials).toBe("include");
    expect(options.headers.has("Authorization")).toBe(false);
  });
  it("handles 204 deletion responses without parsing an empty body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    );
    await expect(
      adminApi("/api/admin/products/p1", { method: "DELETE" })
    ).resolves.toBeUndefined();
  });
  it("exposes status/code rather than pretending forbidden operations succeeded", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 })
        )
    );
    await expect(adminApi("/api/admin/products")).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });
});
