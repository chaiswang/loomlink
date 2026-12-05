import { afterEach, describe, expect, it, vi } from "vitest";
import { adminProcedure, protectedProcedure, router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
const testRouter = router({
  admin: adminProcedure.query(() => true),
  protected: protectedProcedure.query(() => true),
});
function caller(
  localAdmin: unknown,
  role = "admin",
  origin = "https://marketmate.la"
) {
  return testRouter.createCaller({
    req: {
      get: (key: string) =>
        key === "Origin"
          ? origin
          : key === "X-LoomLink-Admin"
            ? "1"
            : undefined,
    },
    res: {},
    user: { id: 1, role, localAdmin },
  } as unknown as TrpcContext);
}
afterEach(() => vi.unstubAllEnvs());
describe("generic tRPC local authorization", () => {
  it("rejects old role-only grants and temporary credentials", async () => {
    vi.stubEnv("MARKETMATE_AUTH_PROVIDER", "username-password");
    vi.stubEnv("MARKETMATE_PUBLIC_ORIGIN", "https://marketmate.la");
    await expect(caller(undefined).admin()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      caller({
        username: "unit",
        permissions: [],
        isSuperAdmin: false,
        mustChangePassword: false,
      }).admin()
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const temporary = caller({
      username: "unit",
      permissions: [],
      isSuperAdmin: true,
      mustChangePassword: true,
    });
    await expect(temporary.admin()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(temporary.protected()).rejects.toMatchObject({
      message: "PASSWORD_CHANGE_REQUIRED",
    });
  });
  it("allows only a fully signed-in Super Admin and a trusted origin", async () => {
    vi.stubEnv("MARKETMATE_AUTH_PROVIDER", "username-password");
    vi.stubEnv("MARKETMATE_PUBLIC_ORIGIN", "https://marketmate.la");
    const identity = {
      username: "unit",
      permissions: [],
      isSuperAdmin: true,
      mustChangePassword: false,
    };
    await expect(caller(identity).admin()).resolves.toBe(true);
    await expect(
      caller(identity, "admin", "https://evil.example").admin()
    ).rejects.toMatchObject({ message: "CSRF_REQUIRED" });
  });
  it("preserves legacy admin behavior when local mode is not selected", async () => {
    vi.stubEnv("MARKETMATE_AUTH_PROVIDER", "manus");
    await expect(caller(undefined).admin()).resolves.toBe(true);
    await expect(caller(undefined, "staff").admin()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
