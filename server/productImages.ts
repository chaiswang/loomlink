import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { storagePut } from "./storage";
import { recordProductImageUpload } from "./productRepository";
import { ProductApiError } from "./productValidation";

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export type ProductImageMimeType = "image/jpeg" | "image/png" | "image/webp";

const acceptedMimeTypes: Record<
  ProductImageMimeType,
  { format: string; extension: string }
> = {
  "image/jpeg": { format: "jpeg", extension: "jpg" },
  "image/png": { format: "png", extension: "png" },
  "image/webp": { format: "webp", extension: "webp" },
};

export function decodeUploadFileName(headerValue: string | undefined) {
  if (!headerValue) return null;
  if (headerValue.length > 768)
    throw new ProductApiError(400, "INVALID_FILE_NAME");
  let decoded: string;
  try {
    decoded = decodeURIComponent(headerValue);
  } catch {
    throw new ProductApiError(400, "INVALID_FILE_NAME");
  }
  const normalized =
    decoded.replaceAll("\\", "/").split("/").pop()?.trim() ?? "";
  if (
    !normalized ||
    normalized.length > 255 ||
    /[\u0000-\u001f\u007f]/.test(normalized)
  ) {
    throw new ProductApiError(400, "INVALID_FILE_NAME");
  }
  return normalized;
}

export async function uploadProductImage(input: {
  data: Buffer;
  mimeType: string;
  originalFileName: string | null;
  uploaderOpenId: string;
}) {
  const { data, uploaderOpenId, originalFileName } = input;
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new ProductApiError(400, "IMAGE_BODY_REQUIRED");
  }
  if (data.length > MAX_PRODUCT_IMAGE_BYTES) {
    throw new ProductApiError(413, "IMAGE_TOO_LARGE");
  }

  const mimeType = input.mimeType.split(";", 1)[0].trim().toLowerCase();
  if (!(mimeType in acceptedMimeTypes)) {
    throw new ProductApiError(415, "UNSUPPORTED_IMAGE_TYPE");
  }
  const acceptedType = acceptedMimeTypes[mimeType as ProductImageMimeType];

  let format: string | undefined;
  try {
    const decoder = sharp(data, {
      failOn: "error",
      limitInputPixels: 25_000_000,
      sequentialRead: true,
    });
    const metadata = await decoder.metadata();
    format = metadata.format;
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > 25_000_000
    ) {
      throw new Error("Image dimensions rejected");
    }
    // Metadata inspection alone can accept a truncated file. stats() forces a full decode.
    await decoder.stats();
  } catch {
    throw new ProductApiError(415, "INVALID_IMAGE_DATA");
  }
  if (format !== acceptedType.format) {
    throw new ProductApiError(415, "IMAGE_MIME_MISMATCH");
  }

  const requestedKey = `products/${randomUUID()}.${acceptedType.extension}`;
  let stored: { key: string; url: string };
  try {
    stored = await storagePut(requestedKey, data, mimeType);
  } catch {
    throw new ProductApiError(503, "STORAGE_UNAVAILABLE");
  }

  // This must remain after storagePut: the metadata only represents completed uploads.
  await recordProductImageUpload({
    key: stored.key,
    uploaderOpenId,
    mimeType: mimeType as ProductImageMimeType,
    sizeBytes: data.length,
    originalFileName,
  });

  return {
    key: stored.key,
    url: stored.url,
    mimeType,
    sizeBytes: data.length,
  };
}
