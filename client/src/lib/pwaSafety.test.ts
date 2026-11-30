import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const publicFile = (path: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../public/${path}`, import.meta.url)),
    "utf8"
  );

const manifest = JSON.parse(publicFile("manifest.json")) as {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  icons: Array<{ src: string; sizes: string; purpose: string }>;
};
const worker = publicFile("service-worker.js");
const offline = publicFile("offline.html");
const entry = readFileSync(
  fileURLToPath(new URL("../main.tsx", import.meta.url)),
  "utf8"
);
const app = readFileSync(
  fileURLToPath(new URL("../App.tsx", import.meta.url)),
  "utf8"
);
const splashController = readFileSync(
  fileURLToPath(new URL("./pwaLaunchSplash.ts", import.meta.url)),
  "utf8"
);
const html = publicFile("../index.html");

describe("MarketMate PWA safety contract", () => {
  it("declares installable standalone app metadata and required icons", () => {
    expect(manifest).toMatchObject({
      name: "MarketMate",
      short_name: "MarketMate",
      start_url: "/",
      scope: "/",
      display: "standalone",
    });
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
      ])
    );
    expect(manifest.icons.map(icon => icon.src)).toEqual(
      expect.arrayContaining([
        "/brand/marketmate-app-icon-192.png",
        "/brand/marketmate-app-icon-512.png",
        "/brand/marketmate-app-icon-maskable-512.png",
      ])
    );
  });

  it("keeps the legacy manifest alias identical and every icon present", () => {
    expect(JSON.parse(publicFile("manifest.webmanifest"))).toEqual(manifest);
    for (const icon of manifest.icons) {
      const bytes = readFileSync(
        fileURLToPath(new URL(`../../public${icon.src}`, import.meta.url))
      );
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    }
    expect(worker).not.toContain('"/manifest.json"');
  });

  it("registers the worker only in production and declares the app manifest", () => {
    expect(entry).toContain("import.meta.env.PROD");
    expect(entry).toContain('register("/service-worker.js", { scope: "/" })');
    expect(html).toContain('rel="manifest" href="/manifest.json"');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain(
      'name="apple-mobile-web-app-title" content="MarketMate"'
    );
    expect(html).toContain('href="/brand/marketmate-app-icon-180.png"');
    expect(offline).toContain('src="/brand/marketmate-app-icon-192.png"');
  });

  it("shows a branded launch splash only in standalone mode until the app is ready", () => {
    expect(html).toContain('id="marketmate-launch-splash"');
    expect(html).toContain('src="/brand/marketmate-mark.webp"');
    expect(html).toContain("MarketMate<span>.</span>");
    expect(html).toContain("@media (display-mode: standalone)");
    expect(html).toContain("@media (prefers-reduced-motion: reduce)");
    expect(splashController).toContain('"(display-mode: standalone)"');
    expect(splashController).toContain("standalone?: boolean");
    expect(splashController).toContain(
      "!isStandaloneDisplayMode && !isIosStandalone"
    );
    expect(splashController).toContain("MINIMUM_SPLASH_MS = 1450");
    expect(splashController).toContain("APP_READY_FALLBACK_MS = 7000");
    expect(splashController).toContain('"marketmate:app-ready"');
    expect(entry).toContain('import "./lib/pwaLaunchSplash"');
    expect(app).toContain('new Event("marketmate:app-ready")');
  });

  it("never caches API, auth, object-storage or dynamic navigation responses", () => {
    for (const path of [
      "/api/",
      "/manus-storage/",
      "/manus-oauth/",
      "/__manus/",
    ]) {
      expect(worker).toContain(path);
    }
    expect(worker).toContain('request.method !== "GET"');
    expect(worker).toContain('request.mode === "navigate"');
    expect(worker).toContain("fetch(request).catch");
    expect(worker).toContain('"/offline.html"');
    expect(worker).toContain("HASHED_BUNDLE_PATTERN");
    expect(worker).toContain("STATIC_MIME_TYPES");
    expect(worker).not.toContain('"/assets/"');
    expect(worker).not.toContain('"/brand/"');
    expect(worker).toContain("Cache-Control");
    expect(worker).toContain("private|no-store");
    expect(worker).not.toMatch(
      /cache\.put\(request, response\.clone\(\)\)[\s\S]*request\.mode ===/
    );
  });
});
