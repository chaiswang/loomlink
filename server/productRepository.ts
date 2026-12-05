import { and, desc, eq, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { productImages, products, type Product } from "../drizzle/schema";
import type { Language } from "../shared/i18n";
import type { Product as PublicProduct } from "../shared/shop";
import { getDb, retryRead } from "./db";
import { isLocalAdminMode } from "./_core/localAdminAuth";
import {
  assertLocalPermissionInTransaction,
  LocalAdminError,
} from "./localAdminRepository";
import type { AdminPermission } from "../shared/adminPermissions";
import {
  ProductApiError,
  type ProductInput,
  type ProductPatch,
} from "./productValidation";

export type AdminProduct = {
  id: string;
  names: Record<Language, string>;
  descriptions: Record<Language, string>;
  category: Product["category"];
  prices: Product["prices"];
  imageKey: string | null;
  image: string | null;
  color: string;
  bestSeller: boolean;
  newArrival: boolean;
  published: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
};

function asIsoString(value: Date) {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function imageUrl(key: string | null) {
  return key ? `/manus-storage/${key}` : null;
}

function toAdminProduct(product: Product): AdminProduct {
  return {
    id: product.id,
    names: product.names,
    descriptions: product.descriptions,
    category: product.category,
    prices: product.prices,
    imageKey: product.imageKey,
    image: imageUrl(product.imageKey),
    color: product.color,
    bestSeller: Boolean(product.bestSeller),
    newArrival: Boolean(product.newArrival),
    published: Boolean(product.published),
    isSample: Boolean(product.isSample),
    createdAt: asIsoString(product.createdAt),
    updatedAt: asIsoString(product.updatedAt),
  };
}

function toPublicProduct(product: Product): PublicProduct {
  return {
    id: product.id,
    title: "products",
    description: "productDetails",
    category: product.category,
    image: imageUrl(product.imageKey) ?? "",
    prices: product.prices,
    bestSeller: Boolean(product.bestSeller),
    newArrival: Boolean(product.newArrival),
    color: product.color,
    localized: {
      names: product.names,
      descriptions: product.descriptions,
    },
  };
}

async function database() {
  const db = await getDb();
  if (!db) throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  return db;
}

type ProductDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type ProductTransaction = Parameters<
  Parameters<ProductDb["transaction"]>[0]
>[0];
async function checkLocalPermission(
  tx: ProductTransaction,
  openId: string,
  permission: AdminPermission
) {
  try {
    await assertLocalPermissionInTransaction(tx, openId, permission);
  } catch (error) {
    if (error instanceof LocalAdminError)
      throw new ProductApiError(error.status, error.code);
    throw error;
  }
}
async function localProductWrite<T>(
  db: ProductDb,
  openId: string,
  permission: AdminPermission,
  operation: (connection: ProductDb | ProductTransaction) => Promise<T>
): Promise<T> {
  if (!isLocalAdminMode()) return operation(db);
  return db.transaction(async tx => {
    await checkLocalPermission(tx, openId, permission);
    return operation(tx);
  });
}

async function requireProduct(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  id: string
) {
  const [product] = await retryRead(() =>
    db
      .select()
      .from(products)
      .where(and(eq(products.id, id), isNull(products.deletedAt)))
      .limit(1)
  );
  if (!product) throw new ProductApiError(404, "PRODUCT_NOT_FOUND");
  return product;
}

async function assertImageAllowed(
  db: Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">,
  imageKey: string | null,
  uploaderOpenId: string,
  existingImageKey: string | null = null
) {
  if (!imageKey || imageKey === existingImageKey) return;
  const [upload] = await retryRead(() =>
    db
      .select({ uploaderOpenId: productImages.uploaderOpenId })
      .from(productImages)
      .where(eq(productImages.key, imageKey))
      .limit(1)
  );
  if (!upload || upload.uploaderOpenId !== uploaderOpenId) {
    throw new ProductApiError(409, "IMAGE_NOT_OWNED_BY_ADMIN");
  }
}

export async function listAdminProducts(): Promise<AdminProduct[]> {
  try {
    const db = await database();
    const rows = await retryRead(() =>
      db
        .select()
        .from(products)
        .where(isNull(products.deletedAt))
        .orderBy(desc(products.updatedAt))
    );
    return rows.map(toAdminProduct);
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}

export async function listCatalogProducts() {
  try {
    const db = await database();
    const rows = await retryRead(() =>
      db
        .select()
        .from(products)
        .where(and(eq(products.published, true), isNull(products.deletedAt)))
        .orderBy(desc(products.createdAt))
    );
    return {
      products: rows.map(toPublicProduct),
      demo: rows.some(product => Boolean(product.isSample)),
    };
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}

export async function createProduct(input: ProductInput, adminOpenId: string) {
  try {
    const db = await database();
    if (input.published && !input.imageKey) {
      throw new ProductApiError(400, "PUBLISHED_PRODUCT_REQUIRES_IMAGE");
    }
    return await localProductWrite(
      db,
      adminOpenId,
      "products.create",
      async connection => {
        await assertImageAllowed(connection, input.imageKey, adminOpenId);
        const id = randomUUID();
        const now = new Date();
        await connection
          .insert(products)
          .values({
            id,
            ...input,
            isSample: false,
            createdAt: now,
            updatedAt: now,
          });
        return toAdminProduct(await requireProduct(connection, id));
      }
    );
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    const code = (error as { code?: unknown } | null)?.code;
    if (code === "ER_DUP_ENTRY")
      throw new ProductApiError(409, "PRODUCT_CONFLICT");
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}

export async function updateProduct(
  id: string,
  patch: ProductPatch,
  adminOpenId: string
) {
  try {
    const db = await database();
    return await db.transaction(async tx => {
      await checkLocalPermission(tx, adminOpenId, "products.edit");
      // Lock before validating the merged state. Concurrent sparse PATCH requests
      // must not publish a product while another request clears its image.
      const [existing] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, id), isNull(products.deletedAt)))
        .limit(1)
        .for("update");
      if (!existing) throw new ProductApiError(404, "PRODUCT_NOT_FOUND");
      const nextImageKey =
        patch.imageKey === undefined ? existing.imageKey : patch.imageKey;
      const nextPublished =
        patch.published === undefined ? existing.published : patch.published;
      if (nextPublished && !nextImageKey) {
        throw new ProductApiError(400, "PUBLISHED_PRODUCT_REQUIRES_IMAGE");
      }
      if (patch.imageKey !== undefined) {
        await assertImageAllowed(
          tx,
          patch.imageKey,
          adminOpenId,
          existing.imageKey
        );
      }
      await tx
        .update(products)
        .set({ ...patch, isSample: false, updatedAt: new Date() })
        .where(and(eq(products.id, id), isNull(products.deletedAt)));
      const updated = await requireProduct(tx, id);
      return toAdminProduct(updated);
    });
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}

export async function softDeleteProduct(id: string, adminOpenId = "") {
  try {
    const db = await database();
    await localProductWrite(
      db,
      adminOpenId,
      "products.delete",
      async connection => {
        await requireProduct(connection, id);
        const now = new Date();
        await connection
          .update(products)
          .set({ deletedAt: now, updatedAt: now })
          .where(and(eq(products.id, id), isNull(products.deletedAt)));
      }
    );
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}

/** Called only after storagePut succeeds; object storage has no runtime delete API. */
export async function recordProductImageUpload(input: {
  key: string;
  uploaderOpenId: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  originalFileName: string | null;
}) {
  try {
    const db = await database();
    if (!isLocalAdminMode()) {
      await db.insert(productImages).values(input);
      return;
    }
    await db.transaction(async tx => {
      try {
        await checkLocalPermission(tx, input.uploaderOpenId, "products.create");
      } catch (error) {
        if (!(error instanceof ProductApiError) || error.status !== 403)
          throw error;
        await checkLocalPermission(tx, input.uploaderOpenId, "products.edit");
      }
      await tx.insert(productImages).values(input);
    });
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}
