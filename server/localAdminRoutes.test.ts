import { describe, expect, it } from "vitest";
import { isLocalAdminMutationCsrfValid } from "./localAdminRoutes";

describe("local administrator mutation CSRF contract", () => {
  const valid = {
    origin: "https://marketmate.example",
    configuredOrigin: "https://marketmate.example",
    authHeader: "1",
    csrfHeader: "header-nonce-value",
    csrfCookie: "header-nonce-value",
  };

  it("accepts only an exact configured HTTPS origin, required marker, and cookie-bound header nonce", () => {
    expect(isLocalAdminMutationCsrfValid(valid)).toBe(true);
    expect(isLocalAdminMutationCsrfValid({ ...valid, origin: "https://evil.example" })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, origin: "https://marketmate.example/" })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, authHeader: undefined })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, authHeader: "0" })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, csrfHeader: "different" })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, csrfCookie: undefined })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, csrfHeader: undefined })).toBe(false);
  });

  it("does not accept a truncated, altered, or missing nonce", () => {
    expect(isLocalAdminMutationCsrfValid({ ...valid, csrfHeader: "header-nonce-valu" })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, csrfHeader: "" })).toBe(false);
    expect(isLocalAdminMutationCsrfValid({ ...valid, csrfCookie: "" })).toBe(false);
  });
});
