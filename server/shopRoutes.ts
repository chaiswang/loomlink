import type { Express } from "express";
import {
  products,
  packages,
  trackingRecords,
  shippingEstimate,
} from "../shared/shop";

export function registerShopRoutes(app: Express) {
  app.get("/api/catalog", (_req, res) =>
    res.json({ products, packages, demo: true })
  );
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
