import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const storageMocks = vi.hoisted(() => ({
  storagePut: vi.fn(),
  storageGetSignedUrl: vi.fn(),
}));
vi.mock("./storage", () => storageMocks);

import { storageGetSignedUrl, storagePut } from "./storage";
import {
  getPaymentSlipImage,
  MAX_PAYMENT_SLIP_BYTES,
  uploadPaymentSlip,
} from "./paymentSlips";

const storagePutMock = vi.mocked(storagePut);
const storageGetSignedUrlMock = vi.mocked(storageGetSignedUrl);
const orderId = "00000000-0000-4000-8000-000000000002";
const persistedKey =
  "private/payment-slips/00000000-0000-4000-8000-000000000001_abcdef12.bin";
const previousJwtSecret = process.env.MANUS_JWT_SECRET;
const previousProjectId = process.env.MANUS_PROJECT_ID;

async function pngBytes() {
  return sharp({
    create: {
      width: 80,
      height: 60,
      channels: 3,
      background: { r: 25, g: 120, b: 210 },
    },
  })
    .png()
    .toBuffer();
}

async function uploadedEnvelope() {
  const inputBytes = await pngBytes();
  storagePutMock.mockResolvedValue({
    key: persistedKey,
    url: "/manus-storage/private/payment-slips/not-for-clients.bin",
  });
  const slip = await uploadPaymentSlip(
    { mimeType: "image/png", base64: inputBytes.toString("base64") },
    orderId
  );
  const stored = storagePutMock.mock.calls[0]?.[1];
  if (!stored || typeof stored === "string")
    throw new Error("Missing mock ciphertext");
  return { inputBytes, slip, envelope: Buffer.from(stored) };
}

beforeEach(() => {
  process.env.MANUS_JWT_SECRET = "unit-test-only-secret-never-used-in-runtime";
  process.env.MANUS_PROJECT_ID = "loomlink-unit-test-project";
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (previousJwtSecret === undefined) delete process.env.MANUS_JWT_SECRET;
  else process.env.MANUS_JWT_SECRET = previousJwtSecret;
  if (previousProjectId === undefined) delete process.env.MANUS_PROJECT_ID;
  else process.env.MANUS_PROJECT_ID = previousProjectId;
});

describe("private payment-slip processing", () => {
  it("rejects malformed base64, oversize payloads, undecodable images, and MIME mismatches before storage", async () => {
    await expect(
      uploadPaymentSlip({ mimeType: "image/png", base64: "%%%=" }, orderId)
    ).rejects.toMatchObject({ status: 400, code: "INVALID_SLIP_DATA" });

    const tooLarge = Buffer.alloc(MAX_PAYMENT_SLIP_BYTES + 1).toString(
      "base64"
    );
    await expect(
      uploadPaymentSlip({ mimeType: "image/png", base64: tooLarge }, orderId)
    ).rejects.toMatchObject({ status: 413, code: "SLIP_TOO_LARGE" });

    await expect(
      uploadPaymentSlip(
        {
          mimeType: "image/png",
          base64: Buffer.from("not a real image").toString("base64"),
        },
        orderId
      )
    ).rejects.toMatchObject({ status: 415, code: "INVALID_SLIP_DATA" });

    await expect(
      uploadPaymentSlip(
        {
          mimeType: "image/jpeg",
          base64: (await pngBytes()).toString("base64"),
        },
        orderId
      )
    ).rejects.toMatchObject({ status: 415, code: "SLIP_MIME_MISMATCH" });
    expect(storagePutMock).not.toHaveBeenCalled();
  });

  it("stores only encrypted bytes under private/payment-slips and returns no stable URL or raw bytes", async () => {
    const { inputBytes, slip, envelope } = await uploadedEnvelope();
    expect(slip).toMatchObject({
      key: persistedKey,
      mimeType: "image/png",
      sizeBytes: expect.any(Number),
    });
    expect(slip).not.toHaveProperty("url");
    expect(storagePutMock).toHaveBeenCalledOnce();
    expect(storagePutMock.mock.calls[0]?.[0]).toMatch(
      /^private\/payment-slips\/[0-9a-f-]+\.bin$/i
    );
    expect(storagePutMock.mock.calls[0]?.[2]).toBe("application/octet-stream");
    expect(envelope.subarray(0, 8).toString("ascii")).toBe("LLSLIP01");
    expect(envelope).not.toEqual(inputBytes);
    expect(envelope.includes(Buffer.from(inputBytes.toString("base64")))).toBe(
      false
    );
    expect(envelope.length).toBe(slip.sizeBytes + 36);
  });

  it("fetches only a short-lived server-side URL and returns decrypted image bytes", async () => {
    const { inputBytes, slip, envelope } = await uploadedEnvelope();
    storageGetSignedUrlMock.mockResolvedValue(
      "https://signed.invalid/object?secret=temporary"
    );
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(envelope, {
        status: 200,
        headers: { "Content-Type": "application/octet-stream" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getPaymentSlipImage(slip, orderId);
    expect(result.mimeType).toBe("image/png");
    expect(result.data).toEqual(expect.any(Buffer));
    expect(result.data.length).toBe(slip.sizeBytes);
    expect(storageGetSignedUrlMock).toHaveBeenCalledWith(persistedKey, 300);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toContain("signed.invalid");
    const decoded = await sharp(result.data).png().toBuffer();
    const original = await sharp(inputBytes).png().toBuffer();
    expect(decoded).toEqual(original);
  });

  it("rejects tampered ciphertext and a slip bound to a different order", async () => {
    const { slip, envelope } = await uploadedEnvelope();
    storageGetSignedUrlMock.mockResolvedValue("https://signed.invalid/object");
    const corrupted = Buffer.from(envelope);
    corrupted[corrupted.length - 1] ^= 1;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(corrupted, { status: 200 }))
    );
    await expect(getPaymentSlipImage(slip, orderId)).rejects.toMatchObject({
      status: 503,
      code: "PAYMENT_SLIP_UNAVAILABLE",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(envelope, { status: 200 }))
    );
    await expect(
      getPaymentSlipImage(slip, "00000000-0000-4000-8000-000000000003")
    ).rejects.toMatchObject({ status: 503, code: "PAYMENT_SLIP_UNAVAILABLE" });
  });
});
