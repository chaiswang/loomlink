import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminPaymentSlip from "../components/AdminPaymentSlip";
import { AdminApiError, fetchAdminPaymentSlip } from "./adminApi";
import { paymentSlipText } from "./paymentSlipText";

const orderId = "93cb41fe-1021-4e23-8123-10c4c5fd0392";
afterEach(() => vi.unstubAllGlobals());

describe("Admin private payment slip", () => {
  it("loads only image bytes through the authenticated order-bound endpoint", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "Content-Type": "image/png" },
      })
    );
    vi.stubGlobal("fetch", fetcher);
    const result = await fetchAdminPaymentSlip(orderId);
    expect(result.blob.type).toBe("image/png");
    expect(result.blob.size).toBe(3);
    expect(result).not.toHaveProperty("url");
    expect(fetcher.mock.calls[0][0]).toBe(
      `/api/admin/orders/${orderId}/payment-slip`
    );
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      cache: "no-store",
      credentials: "include",
    });
  });

  it.each([
    "text/html",
    "application/json",
    "image/svg+xml",
    "application/octet-stream",
  ])(
    "rejects non-slip content instead of rendering a private link: %s",
    async contentType => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response('{"url":"https://files.example/private"}', {
            headers: { "Content-Type": contentType },
          })
        )
      );
      await expect(fetchAdminPaymentSlip(orderId)).rejects.toMatchObject({
        code: "INVALID_SLIP_RESPONSE",
      });
    }
  );

  it("rejects an oversized download before reading its body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("x", {
          headers: {
            "Content-Type": "image/png",
            "Content-Length": String(5 * 1024 * 1024 + 1),
          },
        })
      )
    );
    await expect(fetchAdminPaymentSlip(orderId)).rejects.toMatchObject({
      code: "INVALID_SLIP_RESPONSE",
    });
  });

  it("preserves an authentication failure instead of displaying image data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "AUTHENTICATION_REQUIRED" }), {
          status: 401,
        })
      )
    );
    await expect(fetchAdminPaymentSlip(orderId)).rejects.toBeInstanceOf(
      AdminApiError
    );
  });

  it("does not load or render any image before the authorized user requests it", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("React", React);
    const html = renderToStaticMarkup(
      createElement(AdminPaymentSlip, { orderId, language: "th" })
    );
    expect(html).toContain("ดูสลิป");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("/manus-storage/private");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("provides all private-slip labels in four languages", () => {
    const keys = Object.keys(
      paymentSlipText.en
    ) as (keyof typeof paymentSlipText.en)[];
    for (const dictionary of Object.values(paymentSlipText)) {
      for (const key of keys) expect(dictionary[key].trim()).not.toBe("");
    }
  });
});
