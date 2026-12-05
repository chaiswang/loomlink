import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { HttpError } from "../shared/_core/errors";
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
  decodeUploadFileName,
  MAX_PRODUCT_IMAGE_BYTES,
  uploadProductImage,
} from "./productImages";
import {
  createProduct,
  listAdminProducts,
  softDeleteProduct,
  updateProduct,
} from "./productRepository";
import {
  ProductApiError,
  parseCreateProduct,
  parseProductPatch,
} from "./productValidation";

interface AdminRequest extends Request {
  loomLinkAdmin?: AuthenticatedUser;
}

const JSON_BODY_LIMIT = "256kb";
const PRODUCT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sendError(res: Response, status: number, code: string) {
  res.set("Cache-Control", "no-store").status(status).json({ error: code });
}

function sendThrownError(res: Response, error: unknown) {
  if (error instanceof ProductApiError) {
    sendError(res, error.status, error.code);
    return;
  }
  sendError(res, 500, "INTERNAL_ERROR");
}

function requireAdmin(permission: AdminPermission | AdminPermission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    void sdk
      .authenticateRequest(req)
      .then(user => {
        if (!adminPermissionAllowed(user, permission)) {
          sendError(
            res,
            403,
            user.localAdmin ? "PERMISSION_DENIED" : "ADMIN_REQUIRED"
          );
          return;
        }
        (req as AdminRequest).loomLinkAdmin = user;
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
            sendError(res, 403, "ADMIN_REQUIRED");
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

function currentAdmin(req: Request) {
  const user = (req as AdminRequest).loomLinkAdmin;
  if (!user) throw new ProductApiError(401, "AUTHENTICATION_REQUIRED");
  return user;
}

function requireAdminMutationHeader(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (req.get("X-LoomLink-Admin") !== "1") {
    sendError(res, 403, "CSRF_HEADER_REQUIRED");
    return;
  }
  if (!localAdminMutationOriginAllowed(req)) {
    sendError(res, 403, "CSRF_REQUIRED");
    return;
  }
  next();
}

function parseJsonBody(req: Request, res: Response, next: NextFunction) {
  if (!req.is(["application/json", "application/*+json"])) {
    sendError(res, 415, "JSON_REQUIRED");
    return;
  }
  express.json({ limit: JSON_BODY_LIMIT })(req, res, error => {
    if (!error) {
      next();
      return;
    }
    const parserError = error as { type?: string };
    if (parserError.type === "entity.too.large") {
      sendError(res, 413, "REQUEST_TOO_LARGE");
    } else {
      sendError(res, 400, "INVALID_JSON");
    }
  });
}

function parseRawImageBody(req: Request, res: Response, next: NextFunction) {
  express.raw({ type: "*/*", limit: MAX_PRODUCT_IMAGE_BYTES })(
    req,
    res,
    error => {
      if (!error) {
        next();
        return;
      }
      const parserError = error as { type?: string };
      if (parserError.type === "entity.too.large") {
        sendError(res, 413, "IMAGE_TOO_LARGE");
      } else {
        sendError(res, 400, "INVALID_IMAGE_BODY");
      }
    }
  );
}

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, _next: NextFunction) => {
    void handler(req, res).catch(error => sendThrownError(res, error));
  };
}

function productIdFromRequest(req: Request) {
  const id = req.params.id;
  if (!PRODUCT_ID_PATTERN.test(id))
    throw new ProductApiError(400, "INVALID_PRODUCT_ID");
  return id;
}

export function registerProductRoutes(app: Express) {
  app.get(
    "/api/admin/products",
    requireAdmin("products.view"),
    asyncRoute(async (_req, res) => {
      const products = await listAdminProducts();
      res.json({ products });
    })
  );

  app.post(
    "/api/admin/products",
    requireAdmin("products.create"),
    requireAdminMutationHeader,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      const product = await createProduct(
        parseCreateProduct(req.body),
        currentAdmin(req).openId
      );
      res.status(201).json({ product });
    })
  );

  app.patch(
    "/api/admin/products/:id",
    requireAdmin("products.edit"),
    requireAdminMutationHeader,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      const id = productIdFromRequest(req);
      const product = await updateProduct(
        id,
        parseProductPatch(req.body),
        currentAdmin(req).openId
      );
      res.json({ product });
    })
  );

  app.delete(
    "/api/admin/products/:id",
    requireAdmin("products.delete"),
    requireAdminMutationHeader,
    asyncRoute(async (req, res) => {
      const id = productIdFromRequest(req);
      await softDeleteProduct(id, currentAdmin(req).openId);
      res.status(204).end();
    })
  );

  app.post(
    "/api/admin/product-images",
    requireAdmin(["products.create", "products.edit"]),
    requireAdminMutationHeader,
    parseRawImageBody,
    asyncRoute(async (req, res) => {
      const contentType = req.get("Content-Type") ?? "";
      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const originalFileName = decodeUploadFileName(req.get("X-File-Name"));
      const result = await uploadProductImage({
        data,
        mimeType: contentType,
        originalFileName,
        uploaderOpenId: currentAdmin(req).openId,
      });
      res.status(201).json(result);
    })
  );
}
