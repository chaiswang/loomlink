import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import express from "express";
import { registerProductRoutes } from "./productRoutes";
import { sdk, type AuthenticatedUser } from "./_core/sdk";

let server: Server;
let baseUrl: string;

beforeEach(async () => {
  const app = express();
  registerProductRoutes(app);
  server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Test server did not bind a TCP port");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

async function expectUnauthenticated(response: Response) {
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "AUTHENTICATION_REQUIRED" });
}

describe("admin product route authorization order", () => {
  it("protects product reads with the existing Manus session authenticator", async () => {
    await expectUnauthenticated(await fetch(`${baseUrl}/api/admin/products`));
  });

  it("rejects an unauthenticated mutation before evaluating CSRF or parsing malformed JSON", async () => {
    await expectUnauthenticated(
      await fetch(`${baseUrl}/api/admin/products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not-json",
      })
    );
  });

  it("rejects an unauthenticated binary upload before raw body parsing", async () => {
    await expectUnauthenticated(
      await fetch(`${baseUrl}/api/admin/product-images`, {
        method: "POST",
        headers: { "Content-Type": "image/png" },
        body: Buffer.from([0, 1, 2, 3]),
      })
    );
  });

  // Unit-only identity doubles: no Preview login bypass or database user is created.
  it("rejects an authenticated non-admin for listing and image upload", async () => {
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({
      role: "user",
    } as AuthenticatedUser);
    for (const [path, method] of [
      ["/api/admin/products", "GET"],
      ["/api/admin/product-images", "POST"],
    ]) {
      const response = await fetch(baseUrl + path, { method });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "ADMIN_REQUIRED" });
    }
  });

  it("requires the custom CSRF header before parsing an admin mutation body", async () => {
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({
      role: "admin",
    } as AuthenticatedUser);
    const response = await fetch(`${baseUrl}/api/admin/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not-json",
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "CSRF_HEADER_REQUIRED" });
  });

  it("enforces the 5 MiB route limit for an authorized upload", async () => {
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({
      role: "admin",
    } as AuthenticatedUser);
    const response = await fetch(`${baseUrl}/api/admin/product-images`, {
      method: "POST",
      headers: { "Content-Type": "image/png", "X-LoomLink-Admin": "1" },
      body: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "IMAGE_TOO_LARGE" });
  });
});
