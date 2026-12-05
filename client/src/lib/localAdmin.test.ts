import { afterEach, describe, expect, it, vi } from "vitest";
import { appPath } from "./appPath";
import {
  changeLocalAdminPassword,
  createLocalAdminUser,
  deactivateLocalAdminUser,
  fetchLocalAdminStatus,
  fetchLocalAdminUsers,
  isLocalAdminClientMode,
  loginLocalAdmin,
  logoutLocalAdmin,
  setupLocalAdmin,
  updateLocalAdminUser,
} from "./localAdmin";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("local username/password Stage 2 client", () => {
  it("enables the provider only for username-password at the exact Stage 2 base path", () => {
    expect(
      isLocalAdminClientMode({ authProvider: "username-password" }, "/marketmate-stage2/")
    ).toBe(true);
    expect(isLocalAdminClientMode({ authProvider: "username-password" }, "/")).toBe(false);
    expect(
      isLocalAdminClientMode({ authProvider: "username-password" }, "/marketmate-stage2")
    ).toBe(false);
    expect(isLocalAdminClientMode({ authProvider: "manus" }, "/marketmate-stage2/")).toBe(false);
    expect(isLocalAdminClientMode({ authProvider: "firebase-password" }, "/marketmate-stage2/")).toBe(false);
    expect(isLocalAdminClientMode(undefined, "/marketmate-stage2/")).toBe(false);
  });

  it("loads status through appPath with cookie credentials and no-store cache", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      setupRequired: true,
      username: "ztcpszw1_mangostorelao",
    }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    await expect(fetchLocalAdminStatus()).resolves.toEqual({
      setupRequired: true,
      username: "ztcpszw1_mangostorelao",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      appPath("/api/auth/local/status"),
      expect.objectContaining({
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: expect.objectContaining({ "X-MarketMate-Auth": "1" }),
      })
    );
  });

  it("sends login secrets only in the POST body and a fresh CSRF token only in the header", async () => {
    const csrfToken = "csrf-secret-only-in-header";
    const password = "never-store-this-password-123";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ csrfToken }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, mustChangePassword: true }));
    const storage = { setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", storage);

    await expect(loginLocalAdmin("sample-user", password)).resolves.toEqual({
      ok: true,
      mustChangePassword: true,
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      appPath("/api/auth/local/csrf"),
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
    const headers = new Headers(options.headers);
    expect(url).toBe(appPath("/api/auth/local/login"));
    expect(url).not.toContain(password);
    expect(options).toMatchObject({
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });
    expect(headers.get("X-MarketMate-Auth")).toBe("1");
    expect(headers.get("X-CSRF-Token")).toBe(csrfToken);
    expect(headers.get("Authorization")).toBeNull();
    expect(JSON.parse(String(options.body))).toEqual({ username: "sample-user", password });
    expect(String(options.body)).not.toContain(csrfToken);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.getItem).not.toHaveBeenCalled();
  });

  it("uses CSRF-protected local endpoints and never retains setup/change-password secrets", async () => {
    const fetchMock = vi.fn();
    for (let i = 0; i < 6; i++) {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ csrfToken: `fresh-${i}` }))
        .mockResolvedValueOnce(i === 2 ? new Response(null, { status: 204 }) : jsonResponse({ ok: true }));
    }
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    await setupLocalAdmin("one-time-setup-secret", "new-super-password-123");
    await changeLocalAdminPassword("old-password-secret", "new-password-secret-123");
    await logoutLocalAdmin();

    const mutationPaths = [
      "/api/auth/local/setup",
      "/api/auth/local/change-password",
      "/api/auth/local/logout",
    ];
    for (let i = 0; i < mutationPaths.length; i++) {
      const [url, options] = fetchMock.mock.calls[i * 2 + 1] as [string, RequestInit];
      const headers = new Headers(options.headers);
      expect(url).toBe(appPath(mutationPaths[i]));
      expect(headers.get("X-CSRF-Token")).toBe(`fresh-${i}`);
      expect(headers.get("X-MarketMate-Auth")).toBe("1");
      expect(options.credentials).toBe("include");
      expect(options.cache).toBe("no-store");
    }
    expect(String((fetchMock.mock.calls[1][1] as RequestInit).body)).toContain("one-time-setup-secret");
    expect(String((fetchMock.mock.calls[3][1] as RequestInit).body)).toContain("old-password-secret");
    expect(fetchMock.mock.calls[5][1]).not.toHaveProperty("body");
  });

  it("encodes user search and ids and uses the required local user routes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ accounts: [] }))
      .mockResolvedValueOnce(jsonResponse({ csrfToken: "fresh-create" }))
      .mockResolvedValueOnce(jsonResponse({ account: { id: 7 } }))
      .mockResolvedValueOnce(jsonResponse({ csrfToken: "fresh-update" }))
      .mockResolvedValueOnce(jsonResponse({ account: { id: 7 } }))
      .mockResolvedValueOnce(jsonResponse({ csrfToken: "fresh-delete" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    await fetchLocalAdminUsers("name + username");
    expect(fetchMock.mock.calls[0][0]).toBe(
      appPath("/api/admin/users?search=name%20%2B%20username")
    );
    await createLocalAdminUser({
      username: "new-account",
      name: "New Account",
      password: "temporary-password-123",
      permissions: ["orders.view"],
    });
    await updateLocalAdminUser("id/part", { name: "Updated" });
    await deactivateLocalAdminUser(7);

    expect(fetchMock.mock.calls[2][0]).toBe(appPath("/api/admin/users"));
    expect(fetchMock.mock.calls[4][0]).toBe(appPath("/api/admin/users/id%2Fpart"));
    expect(fetchMock.mock.calls[6][0]).toBe(appPath("/api/admin/users/7"));
    for (const call of [fetchMock.mock.calls[2], fetchMock.mock.calls[4], fetchMock.mock.calls[6]]) {
      const options = call[1] as RequestInit;
      const headers = new Headers(options.headers);
      expect(headers.get("X-MarketMate-Auth")).toBe("1");
      expect(headers.get("X-CSRF-Token")).toMatch(/^fresh-/);
    }
  });
});
