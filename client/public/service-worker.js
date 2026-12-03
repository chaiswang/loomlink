const APP_SCOPE = new URL(".", self.location.href);
const CACHE_ID =
  APP_SCOPE.pathname
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_") || "root";
const CACHE_PREFIX = `marketmate-public-pwa-${CACHE_ID}-`;
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const STATIC_PATHS = [
  "offline.html",
  "brand/marketmate-mark.webp",
  "brand/marketmate-app-icon-180.png",
  "brand/marketmate-app-icon-192.png",
  "brand/marketmate-app-icon-512.png",
  "brand/marketmate-app-icon-maskable-512.png",
  "brand/apple-touch-icon.png",
  "brand/favicon.png",
];
const STATIC_MIME_TYPES = new Map([
  ["offline.html", new Set(["text/html"])],
  ["brand/marketmate-mark.webp", new Set(["image/webp"])],
  ["brand/marketmate-app-icon-180.png", new Set(["image/png"])],
  ["brand/marketmate-app-icon-192.png", new Set(["image/png"])],
  ["brand/marketmate-app-icon-512.png", new Set(["image/png"])],
  ["brand/marketmate-app-icon-maskable-512.png", new Set(["image/png"])],
  ["brand/apple-touch-icon.png", new Set(["image/png"])],
  ["brand/favicon.png", new Set(["image/png"])],
]);
const HASHED_BUNDLE_PATTERN =
  /^assets\/[A-Za-z0-9._-]+-[A-Za-z0-9_-]{8,}\.(?:css|js)$/;

function appUrl(relativePath) {
  return new URL(relativePath, APP_SCOPE).href;
}

function appRelativePath(pathname) {
  if (!pathname.startsWith(APP_SCOPE.pathname)) return "";
  return pathname.slice(APP_SCOPE.pathname.length);
}

function isCacheablePublicResponse(relativePath, response) {
  if (!response.ok || response.type !== "basic") return false;

  const cacheControl = response.headers.get("Cache-Control") || "";
  if (/\b(?:private|no-store)\b/i.test(cacheControl)) return false;

  const mediaType = (response.headers.get("Content-Type") || "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  const exactFileTypes = STATIC_MIME_TYPES.get(relativePath);
  if (exactFileTypes) return exactFileTypes.has(mediaType);
  if (!HASHED_BUNDLE_PATTERN.test(relativePath)) return false;
  if (relativePath.endsWith(".css")) return mediaType === "text/css";
  return (
    mediaType === "text/javascript" || mediaType === "application/javascript"
  );
}

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        STATIC_PATHS.map(async relativePath => {
          const response = await fetch(appUrl(relativePath), {
            cache: "reload",
          });
          if (!isCacheablePublicResponse(relativePath, response)) {
            throw new Error(
              `Refusing to cache unexpected public resource: ${relativePath}`
            );
          }
          await cache.put(appUrl(relativePath), response.clone());
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map(name => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  const relativePath = appRelativePath(url.pathname);
  if (!relativePath) return;

  // Never cache API/auth, Admin documents, or public/private object-storage paths.
  if (
    relativePath === "api" ||
    relativePath.startsWith("api/") ||
    relativePath === "manus-storage" ||
    relativePath.startsWith("manus-storage/") ||
    relativePath === "manus-oauth" ||
    relativePath.startsWith("manus-oauth/") ||
    relativePath.startsWith("__manus/") ||
    relativePath.startsWith("__system__/")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(appUrl("offline.html"))) || Response.error();
      })
    );
    return;
  }

  const isExplicitStaticFile = STATIC_MIME_TYPES.has(relativePath);
  const isFingerprintedBundle = HASHED_BUNDLE_PATTERN.test(relativePath);
  if (!isExplicitStaticFile && !isFingerprintedBundle) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached && isFingerprintedBundle) return cached;

      try {
        const response = await fetch(request);
        if (isCacheablePublicResponse(relativePath, response)) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    })()
  );
});
