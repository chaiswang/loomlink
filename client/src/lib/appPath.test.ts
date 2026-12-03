import { describe, expect, it } from "vitest";
import { createAppPath, normalizeAppBasePath } from "./appPath";
import {
  COOKIE_NAME,
  OAUTH_STATE_COOKIE,
  scopedCookieName,
} from "@shared/const";

describe("application base paths", () => {
  it("normalizes only safe URL path segments", () => {
    expect(normalizeAppBasePath("/")).toBe("/");
    expect(normalizeAppBasePath("marketmate-stage2")).toBe(
      "/marketmate-stage2/"
    );
    expect(normalizeAppBasePath("/marketmate-stage2/")).toBe(
      "/marketmate-stage2/"
    );
    expect(() => normalizeAppBasePath("/stage/../production")).toThrow();
  });

  it("prefixes first-party routes and assets while preserving external URLs", () => {
    const path = createAppPath("/marketmate-stage2/");
    expect(path("/api/trpc")).toBe("/marketmate-stage2/api/trpc");
    expect(path("brand/icon.png")).toBe("/marketmate-stage2/brand/icon.png");
    expect(path("/")).toBe("/marketmate-stage2/");
    expect(path("https://cdn.example/icon.png")).toBe(
      "https://cdn.example/icon.png"
    );
    expect(path("#packages")).toBe("#packages");
    expect(createAppPath("/")("/api/health")).toBe("/api/health");
  });

  it("keeps production cookies unchanged and isolates staged login cookies", () => {
    expect(scopedCookieName(COOKIE_NAME, "/")).toBe(COOKIE_NAME);
    expect(scopedCookieName(COOKIE_NAME, "/marketmate-stage2/")).toBe(
      `${COOKIE_NAME}_marketmate_stage2`
    );
    expect(scopedCookieName(OAUTH_STATE_COOKIE, "/marketmate-stage2/")).toBe(
      `${OAUTH_STATE_COOKIE}_marketmate_stage2`
    );
  });
});
