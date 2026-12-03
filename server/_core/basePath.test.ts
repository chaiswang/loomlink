import { describe, expect, it } from "vitest";
import { normalizeServerBasePath, stripApplicationBasePath } from "./basePath";

describe("server base path", () => {
  it("accepts root or one or more safe path segments", () => {
    expect(normalizeServerBasePath(undefined)).toBe("");
    expect(normalizeServerBasePath("/")).toBe("");
    expect(normalizeServerBasePath("/marketmate-stage2/")).toBe(
      "/marketmate-stage2"
    );
    expect(() => normalizeServerBasePath("/stage/../production")).toThrow();
  });

  it("strips only a complete prefix boundary and retains query strings", () => {
    const base = "/marketmate-stage2";
    expect(stripApplicationBasePath(`${base}/api/health`, base)).toBe(
      "/api/health"
    );
    expect(stripApplicationBasePath(`${base}/?x=1`, base)).toBe("/?x=1");
    expect(stripApplicationBasePath(`${base}?x=1`, base)).toBe("/?x=1");
    expect(stripApplicationBasePath("/marketmate-stage20/api", base)).toBe(
      "/marketmate-stage20/api"
    );
  });
});
