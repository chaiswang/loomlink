import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import sharp from "sharp";
import type { PaymentSlip, PaymentSlipUpload } from "../shared/orders";
import { ENV } from "./_core/env";
import { OrderApiError } from "./orderValidation";
import { storageGetSignedUrl, storagePut } from "./storage";

export const MAX_PAYMENT_SLIP_BYTES = 5 * 1024 * 1024;
const MAX_PAYMENT_SLIP_BASE64_LENGTH =
  Math.ceil(MAX_PAYMENT_SLIP_BYTES / 3) * 4;
const MAX_IMAGE_PIXELS = 25_000_000;
const MAGIC = Buffer.from("LLSLIP01", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const ENVELOPE_BYTES = MAGIC.length + IV_BYTES + TAG_BYTES;
const MAX_ENCRYPTED_BYTES = MAX_PAYMENT_SLIP_BYTES + ENVELOPE_BYTES;
const ENCRYPTION_CONTEXT = "loomlink-payment-slip-encryption-v1";
const ORDER_AAD_CONTEXT = "loomlink-payment-slip-order-v1:";

const formats = {
  "image/jpeg": { sharpFormat: "jpeg", extension: "jpg" },
  "image/png": { sharpFormat: "png", extension: "png" },
  "image/webp": { sharpFormat: "webp", extension: "webp" },
} as const;

const privateKeyPattern =
  /^private\/payment-slips\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}_[0-9a-f]{8}\.bin$/i;

function isSlipMimeType(value: unknown): value is PaymentSlip["mimeType"] {
  return typeof value === "string" && Object.hasOwn(formats, value);
}

function deriveEncryptionKey() {
  const secret = ENV.cookieSecret;
  const projectId = ENV.appId;
  if (!secret || !projectId) {
    throw new OrderApiError(503, "SLIP_ENCRYPTION_UNAVAILABLE");
  }
  // This key is project-scoped and domain-separated from other JWT-secret uses.
  // Changing MANUS_JWT_SECRET or MANUS_PROJECT_ID makes existing envelopes unreadable.
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.from(projectId, "utf8"),
      Buffer.from(ENCRYPTION_CONTEXT, "utf8"),
      32
    )
  );
}

function orderAad(orderId: string) {
  return Buffer.from(`${ORDER_AAD_CONTEXT}${orderId}`, "utf8");
}

function encryptForOrder(orderId: string, plaintext: Buffer) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveEncryptionKey(), iv);
  cipher.setAAD(orderAad(orderId));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, iv, tag, ciphertext]);
}

function decryptForOrder(orderId: string, envelope: Buffer) {
  if (
    envelope.length < ENVELOPE_BYTES + 1 ||
    !envelope.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new Error("Invalid payment-slip envelope");
  }
  const ivStart = MAGIC.length;
  const tagStart = ivStart + IV_BYTES;
  const ciphertextStart = tagStart + TAG_BYTES;
  const iv = envelope.subarray(ivStart, tagStart);
  const tag = envelope.subarray(tagStart, ciphertextStart);
  const ciphertext = envelope.subarray(ciphertextStart);
  const decipher = createDecipheriv("aes-256-gcm", deriveEncryptionKey(), iv);
  decipher.setAAD(orderAad(orderId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function decodeBase64(base64: string) {
  if (!base64 || base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH) {
    throw new OrderApiError(
      base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH ? 413 : 400,
      base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH
        ? "SLIP_TOO_LARGE"
        : "INVALID_SLIP_DATA"
    );
  }
  if (base64.length % 4 !== 0) {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const contentEnd = base64.length - padding;
  for (let index = 0; index < contentEnd; index++) {
    const code = base64.charCodeAt(index);
    const valid =
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      code === 43 ||
      code === 47;
    if (!valid) throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  if (
    (padding > 0 && base64.charCodeAt(base64.length - 1) !== 61) ||
    (padding > 1 && base64.charCodeAt(base64.length - 2) !== 61)
  ) {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  const decodedLength = (base64.length / 4) * 3 - padding;
  if (decodedLength > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(413, "SLIP_TOO_LARGE");
  }
  const data = Buffer.from(base64, "base64");
  if (!data.length || data.toString("base64") !== base64) {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  if (data.length > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(413, "SLIP_TOO_LARGE");
  }
  return data;
}

function encodedOptions(mimeType: PaymentSlip["mimeType"]) {
  switch (mimeType) {
    case "image/jpeg":
      return {
        format: "jpeg" as const,
        options: { quality: 95, chromaSubsampling: "4:4:4" as const },
      };
    case "image/png":
      return {
        format: "png" as const,
        options: { compressionLevel: 9, adaptiveFiltering: true },
      };
    case "image/webp":
      return { format: "webp" as const, options: { quality: 95 } };
  }
}

async function readBounded(response: Response) {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (
      !Number.isSafeInteger(declared) ||
      declared < 0 ||
      declared > MAX_ENCRYPTED_BYTES
    ) {
      throw new Error("Payment-slip object size rejected");
    }
  }
  if (!response.body) throw new Error("Payment-slip object body unavailable");
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ENCRYPTED_BYTES) {
        await reader.cancel();
        throw new Error("Payment-slip object size rejected");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function uploadPaymentSlip(
  input: PaymentSlipUpload,
  orderId: string
): Promise<PaymentSlip> {
  if (!input || typeof input !== "object" || !isSlipMimeType(input.mimeType)) {
    throw new OrderApiError(415, "UNSUPPORTED_SLIP_TYPE");
  }
  if (typeof input.base64 !== "string") {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  const data = decodeBase64(input.base64);
  const expected = formats[input.mimeType];

  let decodedFormat: string | undefined;
  try {
    const decoder = sharp(data, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true,
    });
    const metadata = await decoder.metadata();
    decodedFormat = metadata.format;
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > MAX_IMAGE_PIXELS
    ) {
      throw new Error("Image dimensions rejected");
    }
    // Metadata inspection alone can accept a truncated file; stats() forces full decode.
    await decoder.stats();
  } catch {
    throw new OrderApiError(415, "INVALID_SLIP_DATA");
  }
  if (decodedFormat !== expected.sharpFormat) {
    throw new OrderApiError(415, "SLIP_MIME_MISMATCH");
  }

  let sanitized: Buffer;
  try {
    const output = encodedOptions(input.mimeType);
    sanitized = await sharp(data, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true,
    })
      .rotate()
      .toFormat(output.format, output.options)
      .toBuffer();
  } catch {
    throw new OrderApiError(415, "INVALID_SLIP_DATA");
  }
  if (!sanitized.length) throw new OrderApiError(415, "INVALID_SLIP_DATA");
  if (sanitized.length > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(413, "SLIP_TOO_LARGE");
  }

  let encrypted: Buffer;
  try {
    encrypted = encryptForOrder(orderId, sanitized);
  } catch (error) {
    if (error instanceof OrderApiError) throw error;
    throw new OrderApiError(503, "SLIP_ENCRYPTION_UNAVAILABLE");
  }
  const requestedKey = `private/payment-slips/${randomUUID()}.bin`;
  let stored: { key: string; url: string };
  try {
    stored = await storagePut(
      requestedKey,
      encrypted,
      "application/octet-stream"
    );
  } catch {
    throw new OrderApiError(503, "STORAGE_UNAVAILABLE");
  }
  if (!privateKeyPattern.test(stored.key)) {
    throw new OrderApiError(503, "STORAGE_UNAVAILABLE");
  }
  return {
    key: stored.key,
    mimeType: input.mimeType,
    sizeBytes: sanitized.length,
  };
}

export async function getPaymentSlipImage(
  slip: PaymentSlip,
  orderId: string
): Promise<{ mimeType: PaymentSlip["mimeType"]; data: Buffer }> {
  if (
    !privateKeyPattern.test(slip.key) ||
    !isSlipMimeType(slip.mimeType) ||
    !Number.isSafeInteger(slip.sizeBytes) ||
    slip.sizeBytes < 1 ||
    slip.sizeBytes > MAX_PAYMENT_SLIP_BYTES
  ) {
    throw new OrderApiError(404, "PAYMENT_SLIP_NOT_FOUND");
  }
  let objectBytes: Buffer;
  try {
    const signedUrl = await storageGetSignedUrl(slip.key, 300);
    const response = await fetch(signedUrl, {
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Payment-slip object fetch failed");
    objectBytes = await readBounded(response);
  } catch {
    throw new OrderApiError(503, "PAYMENT_SLIP_UNAVAILABLE");
  }

  let data: Buffer;
  try {
    data = decryptForOrder(orderId, objectBytes);
  } catch {
    throw new OrderApiError(503, "PAYMENT_SLIP_UNAVAILABLE");
  }
  if (data.length !== slip.sizeBytes) {
    throw new OrderApiError(503, "PAYMENT_SLIP_UNAVAILABLE");
  }
  return { mimeType: slip.mimeType, data };
}
