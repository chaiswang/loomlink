import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { HttpError } from "../shared/_core/errors";
import type { AccountRole } from "../shared/orders";
import type { AuthenticatedUser } from "./_core/sdk";
import { sdk } from "./_core/sdk";
import { isDatabaseConfigured } from "./db";
import type { AdminPermission } from "../shared/adminPermissions";
import { LocalAdminError } from "./localAdminRepository";
import {
  adminPermissionAllowed,
  localAdminMutationOriginAllowed,
} from "./adminAuthorization";
import {
  advanceFulfillment,
  assertPaymentReportable,
  changeStaffRole,
  createOrder,
  decidePayment,
  getAdminOrder,
  getPaymentSlipMetadata,
  getPublicOrder,
  listAdminOrders,
  listStaff,
  reportPayment,
  updateShipping,
} from "./orderRepository";
import { getPaymentSlipImage, uploadPaymentSlip } from "./paymentSlips";
import {
  OrderApiError,
  parseAdminOrderQuery,
  parseCreateOrder,
  parseFulfillment,
  parseOrderId,
  parseOrderReference,
  parsePaymentDecision,
  parseReportPayment,
  parseShipping,
  parseStaffRole,
} from "./orderValidation";

interface OrderRequest extends Request {
  loomLinkUser?: AuthenticatedUser;
}

const JSON_BODY_LIMIT = "256kb";
const PAYMENT_REPORT_JSON_BODY_LIMIT = "8mb";
const RATE_WINDOW_MS = 60_000;
const RATE_LIMITS = { create: 10, report: 12, lookup: 90 } as const;
const MAX_RATE_KEYS = 5_000;
const rateWindows = new Map<string, { startedAt: number; count: number }>();
let rateRequests = 0;

function sendError(res: Response, status: number, code: string) {
  res.set("Cache-Control", "no-store").status(status).json({ error: code });
}

function sendThrownError(res: Response, error: unknown) {
  if (error instanceof OrderApiError) {
    sendError(res, error.status, error.code);
    return;
  }
  sendError(res, 500, "INTERNAL_ERROR");
}

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, _next: NextFunction) => {
    void handler(req, res).catch(error => sendThrownError(res, error));
  };
}

function requireRoles(roles: AccountRole[], permission?: AdminPermission) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    void sdk
      .authenticateRequest(req)
      .then(user => {
        const localMode =
          !!user.localAdmin ||
          process.env.MARKETMATE_AUTH_PROVIDER === "username-password";
        if (
          localMode &&
          (!permission || !adminPermissionAllowed(user, permission))
        ) {
          sendError(res, 403, "PERMISSION_DENIED");
          return;
        }
        if (!localMode && !roles.includes(user.role)) {
          sendError(
            res,
            roles.length === 1 && roles[0] === "admin" ? 403 : 403,
            roles.length === 1 && roles[0] === "admin"
              ? "ADMIN_REQUIRED"
              : "STAFF_REQUIRED"
          );
          return;
        }
        (req as OrderRequest).loomLinkUser = user;
        next();
      })
      .catch(error => {
        if (error instanceof LocalAdminError) {
          sendError(res, error.status, error.code);
          return;
        }
        if (error instanceof HttpError && error.statusCode === 403) {
          if (
            error.message === "Invalid session cookie" ||
            error.message === "User not found"
          ) {
            sendError(res, 401, "AUTHENTICATION_REQUIRED");
          } else if (error.message === "Failed to sync user info") {
            sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
          } else {
            sendError(
              res,
              403,
              roles.length === 1 && roles[0] === "admin"
                ? "ADMIN_REQUIRED"
                : "STAFF_REQUIRED"
            );
          }
          return;
        }
        sendError(
          res,
          isDatabaseConfigured() ? 503 : 401,
          isDatabaseConfigured()
            ? "DATABASE_UNAVAILABLE"
            : "AUTHENTICATION_REQUIRED"
        );
      });
  };
}

function currentUser(req: Request) {
  const user = (req as OrderRequest).loomLinkUser;
  if (!user) throw new OrderApiError(401, "AUTHENTICATION_REQUIRED");
  return user;
}

function requireMutationHeader(
  header: "X-LoomLink-Admin" | "X-LoomLink-Order"
) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.get(header) !== "1") {
      sendError(res, 403, "CSRF_HEADER_REQUIRED");
      return;
    }
    if (
      header === "X-LoomLink-Admin" &&
      !localAdminMutationOriginAllowed(req)
    ) {
      sendError(res, 403, "CSRF_REQUIRED");
      return;
    }
    next();
  };
}

function parseJsonBody(limit = JSON_BODY_LIMIT) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.is(["application/json", "application/*+json"])) {
      sendError(res, 415, "JSON_REQUIRED");
      return;
    }
    express.json({ limit })(req, res, error => {
      if (!error) return next();
      const parserError = error as { type?: string };
      sendError(
        res,
        parserError.type === "entity.too.large" ? 413 : 400,
        parserError.type === "entity.too.large"
          ? "REQUEST_TOO_LARGE"
          : "INVALID_JSON"
      );
    });
  };
}

function clientAddress(req: Request) {
  // Do not trust X-Forwarded-For: it is client-controlled on this deployment.
  const raw = req.socket.remoteAddress ?? "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

function publicBurstLimit(category: keyof typeof RATE_LIMITS) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    const now = Date.now();
    const key = `${category}:${clientAddress(req)}`;
    if ((++rateRequests & 127) === 0) {
      for (const [entry, window] of rateWindows) {
        if (now - window.startedAt >= RATE_WINDOW_MS) rateWindows.delete(entry);
      }
    }
    let window = rateWindows.get(key);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS) {
      if (!window && rateWindows.size >= MAX_RATE_KEYS) {
        const oldest = rateWindows.keys().next().value;
        if (oldest !== undefined) rateWindows.delete(oldest);
      }
      window = { startedAt: now, count: 0 };
      rateWindows.set(key, window);
    }
    if (window.count >= RATE_LIMITS[category]) {
      sendError(res, 429, "RATE_LIMITED");
      return;
    }
    window.count += 1;
    next();
  };
}

export function resetOrderRateLimitsForTests() {
  rateWindows.clear();
  rateRequests = 0;
}

export function registerOrderRoutes(app: Express) {
  app.post(
    "/api/orders",
    publicBurstLimit("create"),
    requireMutationHeader("X-LoomLink-Order"),
    parseJsonBody(),
    asyncRoute(async (req, res) => {
      const result = await createOrder(parseCreateOrder(req.body));
      res
        .set("Cache-Control", "no-store")
        .status(result.created ? 201 : 200)
        .json({ order: result.order });
    })
  );

  app.get(
    "/api/orders/:reference",
    publicBurstLimit("lookup"),
    asyncRoute(async (req, res) => {
      const reference = parseOrderReference(req.params.reference);
      const order = await getPublicOrder(reference);
      res.set("Cache-Control", "no-store").json({ order });
    })
  );

  app.post(
    "/api/orders/:reference/payment-report",
    publicBurstLimit("report"),
    requireMutationHeader("X-LoomLink-Order"),
    parseJsonBody(PAYMENT_REPORT_JSON_BODY_LIMIT),
    asyncRoute(async (req, res) => {
      const reference = parseOrderReference(req.params.reference);
      const { slip: upload, ...report } = parseReportPayment(req.body);
      const orderId = await assertPaymentReportable(reference);
      const slip = upload
        ? await uploadPaymentSlip(upload, orderId)
        : undefined;
      const result = await reportPayment(reference, report, slip);
      res.set("Cache-Control", "no-store").json({ order: result.order });
    })
  );

  app.get(
    "/api/admin/orders",
    requireRoles(["staff", "admin"], "orders.view"),
    asyncRoute(async (req, res) => {
      const filters = parseAdminOrderQuery(
        req.query as Record<string, unknown>
      );
      const result = await listAdminOrders(filters);
      res.set("Cache-Control", "no-store").json(result);
    })
  );

  app.get(
    "/api/admin/orders/:id",
    requireRoles(["staff", "admin"], "orders.view"),
    asyncRoute(async (req, res) => {
      const order = await getAdminOrder(parseOrderId(req.params.id));
      res.set("Cache-Control", "no-store").json({ order });
    })
  );

  app.get(
    "/api/admin/orders/:id/payment-slip",
    requireRoles(["staff", "admin"], "orders.view"),
    asyncRoute(async (req, res) => {
      const { orderId, slip } = await getPaymentSlipMetadata(
        parseOrderId(req.params.id)
      );
      const image = await getPaymentSlipImage(slip, orderId);
      const extension =
        image.mimeType === "image/jpeg"
          ? "jpg"
          : image.mimeType === "image/png"
            ? "png"
            : "webp";
      res
        .set({
          "Cache-Control": "private, no-store",
          Pragma: "no-cache",
          Expires: "0",
          "X-Content-Type-Options": "nosniff",
          "Content-Type": image.mimeType,
          "Content-Disposition": `inline; filename="payment-slip.${extension}"`,
        })
        .send(image.data);
    })
  );

  app.post(
    "/api/admin/orders/:id/payment",
    requireRoles(["staff", "admin"], "orders.manage"),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody(),
    asyncRoute(async (req, res) => {
      const decision = parsePaymentDecision(req.body);
      const order = await decidePayment(
        parseOrderId(req.params.id),
        decision.decision,
        decision.note,
        currentUser(req).openId
      );
      res.set("Cache-Control", "no-store").json({ order });
    })
  );

  app.post(
    "/api/admin/orders/:id/fulfillment",
    requireRoles(["staff", "admin"], "orders.manage"),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody(),
    asyncRoute(async (req, res) => {
      const input = parseFulfillment(req.body);
      const order = await advanceFulfillment(
        parseOrderId(req.params.id),
        input.state,
        input.note,
        currentUser(req).openId
      );
      res.set("Cache-Control", "no-store").json({ order });
    })
  );

  app.patch(
    "/api/admin/orders/:id/shipping",
    requireRoles(["staff", "admin"], "orders.manage"),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody(),
    asyncRoute(async (req, res) => {
      const input = parseShipping(req.body);
      const order = await updateShipping(
        parseOrderId(req.params.id),
        input.shippingLak,
        input.note,
        currentUser(req).openId
      );
      res.set("Cache-Control", "no-store").json({ order });
    })
  );

  app.get(
    "/api/admin/staff",
    requireRoles(["admin"]),
    asyncRoute(async (req, res) => {
      if (Object.keys(req.query).some(key => key !== "search")) {
        throw new OrderApiError(400, "INVALID_QUERY");
      }
      if (
        req.query.search !== undefined &&
        typeof req.query.search !== "string"
      ) {
        throw new OrderApiError(400, "INVALID_SEARCH");
      }
      const search =
        typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search.length > 200) throw new OrderApiError(400, "INVALID_SEARCH");
      const accounts = await listStaff(search);
      res.set("Cache-Control", "no-store").json({ accounts });
    })
  );

  app.patch(
    "/api/admin/staff/:id",
    requireRoles(["admin"]),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody(),
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0)
        throw new OrderApiError(400, "INVALID_ACCOUNT_ID");
      const role = parseStaffRole(req.body);
      const account = await changeStaffRole(id, role, currentUser(req).openId);
      res.set("Cache-Control", "no-store").json({ account });
    })
  );
}
