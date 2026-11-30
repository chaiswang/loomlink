import type { Express } from "express";
import {
  products as sampleProducts,
  packages,
  trackingRecords,
  shippingEstimate,
} from "../shared/shop";
import { isDatabaseConfigured } from "./db";
import { listCatalogProducts } from "./productRepository";
import { ProductApiError } from "./productValidation";

export function registerShopRoutes(app: Express) {
  app.get("/api/catalog", async (_req, res) => {
    if (!isDatabaseConfigured()) {
      res.json({ products: sampleProducts, packages, demo: true });
      return;
    }
    try {
      const catalog = await listCatalogProducts();
      res.json({ ...catalog, packages });
    } catch (error) {
      if (error instanceof ProductApiError) {
        res.status(error.status).json({ error: error.code });
        return;
      }
      res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    }
  });

  app.get("/api/tracking/:id", (req, res) => {
    const id = String(req.params.id).trim().toUpperCase();
    if (!/^VNLA-\d{4}$/.test(id)) {
      res.status(400).json({ error: "INVALID_TRACKING_ID" });
      return;
    }
    const record = trackingRecords.find(record => record.id === id);
    if (!record) {
      res.status(404).json({ error: "TRACKING_NOT_FOUND" });
      return;
    }
    res.set("Cache-Control", "no-store").json({ record, demo: true });
  });

  app.get("/api/shipping-estimate", (req, res) => {
    const mode = req.query.mode === "count" ? "count" : "weight";
    const estimate = shippingEstimate(Number(req.query.value), mode);
    if (!estimate.valid) {
      res.status(400).json({ error: "INVALID_INPUT" });
      return;
    }
    res.json({
      ...estimate,
      currency: "VND",
      settlementCurrency: "LAK",
      garmentWeightAssumptionKg: mode === "count" ? 0.3 : null,
    });
  });
}
