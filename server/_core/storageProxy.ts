import type { Express } from "express";
import { ENV } from "./env";

export function isPublicStorageImageKey(key: string) {
  if (!key || key.length > 1024 || !/^[A-Za-z0-9_./-]+$/.test(key))
    return false;
  if (
    key
      .split("/")
      .some(segment => !segment || segment === "." || segment === "..")
  )
    return false;
  // Exact legacy public-image namespaces used by this project, plus V2 public/.
  return (
    /^public\/.+\.(?:png|jpe?g|webp|gif|avif)$/i.test(key) ||
    /^async-images\/[A-Za-z0-9_-]+\/image-\d+\.webp$/.test(key) ||
    /^products\/[0-9a-f-]{36}_[0-9a-f]{8}\.(?:jpg|png|webp)$/i.test(key)
  );
}

export function registerStorageProxy(app: Express) {
  app.get("/manus-storage/*", async (req, res) => {
    res
      .set("Cache-Control", "no-store")
      .set("X-Content-Type-Options", "nosniff");
    const key = (req.params as Record<string, string>)[0];
    if (!isPublicStorageImageKey(key ?? "")) {
      // In particular private/ is never served, even with valid storage credentials.
      res.status(404).send("Not found");
      return;
    }
    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
      res.status(503).send("Public image storage not configured");
      return;
    }

    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        ENV.forgeApiUrl.replace(/\/+$/, "") + "/"
      );
      forgeUrl.searchParams.set("path", key);
      const forgeResp = await fetch(forgeUrl, {
        headers: { Authorization: `Bearer ${ENV.forgeApiKey}` },
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
      if (!forgeResp.ok) {
        res
          .status(forgeResp.status === 404 ? 404 : 502)
          .send("Public image unavailable");
        return;
      }
      const payload: unknown = await forgeResp.json();
      const url =
        payload && typeof payload === "object" && "url" in payload
          ? payload.url
          : undefined;
      if (typeof url !== "string" || new URL(url).protocol !== "https:") {
        res.status(502).send("Public image unavailable");
        return;
      }
      res.redirect(307, url);
    } catch {
      // Never log credentials, signed URLs or upstream error bodies.
      res.status(502).send("Public image unavailable");
    }
  });
}
