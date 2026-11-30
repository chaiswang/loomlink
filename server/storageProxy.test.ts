import { afterEach, describe, expect, it, vi } from "vitest";
import type { Express, Request, Response } from "express";
import {
  isPublicStorageImageKey,
  registerStorageProxy,
} from "./_core/storageProxy";

const uploaded = "products/00000000-0000-4000-8000-000000000001_abcdef12.png";

function handler() {
  let callback: ((req: Request, res: Response) => Promise<void>) | undefined;
  registerStorageProxy({
    get: (_path: string, fn: typeof callback) => {
      callback = fn;
    },
  } as unknown as Express);
  return async (key: string) => {
    const res = {
      set: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      redirect: vi.fn().mockReturnThis(),
    };
    await callback!(
      { params: { 0: key } } as unknown as Request,
      res as unknown as Response
    );
    return res;
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("external-host public storage resolver", () => {
  it("allows only known public image namespaces", () => {
    for (const key of [
      uploaded,
      "async-images/AbC_123/image-1.webp",
      "public/products/photo_1.webp",
    ]) {
      expect(isPublicStorageImageKey(key)).toBe(true);
    }
  });
  it.each([
    "private/payment-slips/secret.bin",
    "private/slip.png",
    "public/../private/slip.png",
    "public/./photo.png",
    "public//photo.png",
    "public/a%2fb.png",
    "public/a\\b.png",
    "public/file.svg",
    "public/secret.txt",
    "other/photo.png",
    "",
    "/public/photo.png",
  ])(
    "rejects non-public or malformed key %s before contacting storage",
    async key => {
      const upstream = vi.fn();
      vi.stubGlobal("fetch", upstream);
      const res = await handler()(key);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(upstream).not.toHaveBeenCalled();
    }
  );
  it("fails closed when credentials are absent", async () => {
    vi.stubEnv("MANUS_API_URL", "");
    vi.stubEnv("MANUS_API_KEY", "");
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const res = await handler()(uploaded);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("resolves public images through a server-only credential with no-store", async () => {
    vi.stubEnv("MANUS_API_URL", "https://storage.example.invalid/");
    vi.stubEnv("MANUS_API_KEY", "test-only-server-key");
    const upstream = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            url: "https://cdn.example.invalid/public-image?signature=test",
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", upstream);
    const res = await handler()(uploaded);
    expect(String(upstream.mock.calls[0][0])).toContain(
      encodeURIComponent(uploaded)
    );
    expect(upstream.mock.calls[0][1].headers).toEqual({
      Authorization: "Bearer test-only-server-key",
    });
    expect(res.set).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(res.redirect).toHaveBeenCalledWith(
      307,
      "https://cdn.example.invalid/public-image?signature=test"
    );
  });
  it.each([
    "http://insecure.example.invalid/a.png",
    "javascript:alert(1)",
    "not-a-url",
    null,
  ])("rejects bad upstream image URLs without exposing them", async url => {
    vi.stubEnv("MANUS_API_URL", "https://storage.example.invalid/");
    vi.stubEnv("MANUS_API_KEY", "test-only-server-key");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ url }), { status: 200 })
        )
    );
    const res = await handler()(uploaded);
    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith("Public image unavailable");
  });
  it("does not log or forward storage error bodies", async () => {
    vi.stubEnv("MANUS_API_URL", "https://storage.example.invalid/");
    vi.stubEnv("MANUS_API_KEY", "test-only-server-key");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("upstream-secret-error-body", { status: 403 })
        )
    );
    const res = await handler()(uploaded);
    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.send).toHaveBeenCalledWith("Public image unavailable");
  });
});
