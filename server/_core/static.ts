import express, { type Express } from "express";
import fs from "node:fs";
import path from "node:path";

export function serveStatic(app: Express) {
  const distPath =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(path.join(distPath, "index.html"))) {
    throw new Error("Production frontend build missing; build before startup");
  }

  app.use(
    express.static(distPath, {
      dotfiles: "deny",
      setHeaders(res, filePath) {
        if (
          [
            "service-worker.js",
            "manifest.json",
            "manifest.webmanifest",
            "index.html",
          ].includes(path.basename(filePath))
        ) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    })
  );
  app.get("/404", (_req, res) => {
    res.status(404).sendFile(path.join(distPath, "index.html"));
  });
  app.get("*", (req, res) => {
    // Do not mask a missing API/storage object/PWA asset with HTTP-200 HTML.
    if (
      /^\/(?:api|manus-storage)(?:\/|$)/.test(req.path) ||
      path.extname(req.path) ||
      req.path.split("/").some(segment => segment.startsWith("."))
    ) {
      res.status(404).type("text/plain").send("Not found");
      return;
    }
    res.sendFile(path.join(distPath, "index.html"));
  });
}
