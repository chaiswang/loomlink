import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { ProductApiError } from "./productValidation";

vi.mock("./storage", () => ({ storagePut: vi.fn() }));
vi.mock("./productRepository", () => ({ recordProductImageUpload: vi.fn() }));

import { storagePut } from "./storage";
import { recordProductImageUpload } from "./productRepository";
import {
  decodeUploadFileName,
  MAX_PRODUCT_IMAGE_BYTES,
  uploadProductImage,
} from "./productImages";

const storagePutMock = vi.mocked(storagePut);
const recordUploadMock = vi.mocked(recordProductImageUpload);

async function pngBytes() {
  return sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 25, g: 120, b: 210 },
    },
  })
    .png()
    .toBuffer();
}

afterEach(() => vi.clearAllMocks());

describe("product image upload validation", () => {
  it("fully decodes a matching PNG and records ownership only after storage succeeds", async () => {
    const data = await pngBytes();
    storagePutMock.mockResolvedValue({
      key: "products/abc.png",
      url: "/manus-storage/products/abc.png",
    });
    recordUploadMock.mockResolvedValue(undefined);

    const result = await uploadProductImage({
      data,
      mimeType: "image/png",
      originalFileName: "shirt.png",
      uploaderOpenId: "oauth-user-id",
    });

    expect(result).toMatchObject({
      key: "products/abc.png",
      url: "/manus-storage/products/abc.png",
      mimeType: "image/png",
      sizeBytes: data.length,
    });
    expect(storagePutMock).toHaveBeenCalledOnce();
    expect(recordUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "products/abc.png",
        uploaderOpenId: "oauth-user-id",
        mimeType: "image/png",
        sizeBytes: data.length,
        originalFileName: "shirt.png",
      })
    );
    expect(storagePutMock.mock.invocationCallOrder[0]).toBeLessThan(
      recordUploadMock.mock.invocationCallOrder[0]
    );
  });

  it("rejects a declared MIME that does not match the decoded image format", async () => {
    await expect(
      uploadProductImage({
        data: await pngBytes(),
        mimeType: "image/jpeg",
        originalFileName: null,
        uploaderOpenId: "oauth-user-id",
      })
    ).rejects.toMatchObject({ status: 415, code: "IMAGE_MIME_MISMATCH" });
    expect(storagePutMock).not.toHaveBeenCalled();
    expect(recordUploadMock).not.toHaveBeenCalled();
  });

  it("rejects corrupt image bytes even when their Content-Type claims PNG", async () => {
    await expect(
      uploadProductImage({
        data: Buffer.from("not an image"),
        mimeType: "image/png",
        originalFileName: null,
        uploaderOpenId: "oauth-user-id",
      })
    ).rejects.toMatchObject({ status: 415, code: "INVALID_IMAGE_DATA" });
    expect(storagePutMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported media types and payloads over five MiB before storage", async () => {
    await expect(
      uploadProductImage({
        data: Buffer.from([1]),
        mimeType: "image/gif",
        originalFileName: null,
        uploaderOpenId: "oauth-user-id",
      })
    ).rejects.toMatchObject({ status: 415, code: "UNSUPPORTED_IMAGE_TYPE" });
    await expect(
      uploadProductImage({
        data: Buffer.alloc(MAX_PRODUCT_IMAGE_BYTES + 1),
        mimeType: "image/png",
        originalFileName: null,
        uploaderOpenId: "oauth-user-id",
      })
    ).rejects.toMatchObject({ status: 413, code: "IMAGE_TOO_LARGE" });
    expect(storagePutMock).not.toHaveBeenCalled();
  });

  it("does not report success when metadata persistence fails after storage", async () => {
    storagePutMock.mockResolvedValue({
      key: "products/orphan.png",
      url: "/manus-storage/products/orphan.png",
    });
    recordUploadMock.mockRejectedValue(
      new ProductApiError(503, "DATABASE_UNAVAILABLE")
    );
    await expect(
      uploadProductImage({
        data: await pngBytes(),
        mimeType: "image/png",
        originalFileName: null,
        uploaderOpenId: "oauth-user-id",
      })
    ).rejects.toMatchObject({ status: 503, code: "DATABASE_UNAVAILABLE" });
    expect(storagePutMock).toHaveBeenCalledOnce();
  });

  it("decodes percent-encoded filenames and rejects malformed encodings", () => {
    expect(decodeUploadFileName("summer%20shirt.png")).toBe("summer shirt.png");
    expect(decodeUploadFileName(undefined)).toBeNull();
    expect(() => decodeUploadFileName("broken%XZ")).toThrowError(
      ProductApiError
    );
  });
});
