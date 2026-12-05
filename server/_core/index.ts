import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { isFirebasePasswordMode } from "./firebaseAuth";
import { isLocalAdminMode } from "./localAdminAuth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./static";
import { registerStorageProxy } from "./storageProxy";
import { registerShopRoutes } from "../shopRoutes";
import { registerProductRoutes } from "../productRoutes";
import { registerOrderRoutes } from "../orderRoutes";
import { registerFirebaseAuthRoutes } from "../firebaseAuthRoutes";
import { registerLocalAdminRoutes } from "../localAdminRoutes";
import { isDatabaseConfigured, pingDatabase } from "../db";
import { getServerBasePath, stripApplicationBasePath } from "./basePath";

async function startServer() {
  const app = express();
  const server = createServer(app);
  const basePath = getServerBasePath();
  const firebasePasswordMode = isFirebasePasswordMode();
  const localAdminMode = isLocalAdminMode();

  // cPanel Passenger may preserve or strip the application's mount prefix.
  // Accept both forms, but strip only an exact path-segment boundary.
  app.use((req, _res, next) => {
    req.url = stripApplicationBasePath(req.url, basePath);
    next();
  });

  app.get("/api/health", async (_req, res) => {
    try {
      if (isDatabaseConfigured() && !(await pingDatabase())) {
        res.status(503).json({ status: "not_ready", database: "unavailable" });
        return;
      }
      res.json({
        status: "ok",
        database: isDatabaseConfigured() ? "ready" : "not_configured",
      });
    } catch {
      res.status(503).json({ status: "not_ready", database: "unavailable" });
    }
  });

  // Manus gateways resolve these paths themselves. Only external hosts opt in.
  if (process.env.MARKETMATE_EXTERNAL_STORAGE_PROXY === "1") {
    registerStorageProxy(app);
  }

  // These routes install their own body parsers after authentication and CSRF checks.
  registerProductRoutes(app);
  registerShopRoutes(app);
  registerOrderRoutes(app);
  if (firebasePasswordMode) registerFirebaseAuthRoutes(app);
  if (localAdminMode) registerLocalAdminRoutes(app);

  // General parsers remain available to OAuth and tRPC routes.
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/platform/config.js", (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/javascript")
      .send(publicPlatformScript());
  });
  if (!firebasePasswordMode && !localAdminMode) registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  server.on("error", error => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () =>
    console.log(`Server listening on port ${port}`)
  );
}

startServer().catch(error => {
  console.error(error);
  process.exit(1);
});
