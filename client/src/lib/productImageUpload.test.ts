import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getProductImageDimensions,
  prepareProductImageUpload,
  ProductImageUploadError,
} from "./productImageUpload";

afterEach(() => vi.unstubAllGlobals());

function makeFile(size = 500, type = "image/jpeg", name = "product.jpg"): File {
  return new File([new Uint8Array(size)], name, { type, lastModified: 1234 });
}

function installImage(
  options: {
    width?: number;
    height?: number;
    fails?: boolean;
  } = {}
) {
  class MockImage {
    naturalWidth = options.width ?? 3200;
    naturalHeight = options.height ?? 1600;
    onload: ((event: Event) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;

    set src(_value: string) {
      queueMicrotask(() => {
        if (options.fails) this.onerror?.(new Event("error"));
        else this.onload?.(new Event("load"));
      });
    }
  }

  vi.stubGlobal("Image", MockImage);
}

function installObjectUrls() {
  const createObjectURL = vi.fn(() => "blob:product-image");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  return { createObjectURL, revokeObjectURL };
}

function makeBlob(size: number, type: string): Blob {
  return new Blob([new Uint8Array(size)], { type });
}

function installCanvas(
  options: {
    context?: boolean;
    drawFails?: boolean;
    webpBlob?: Blob | null;
    jpegBlob?: Blob | null;
  } = {}
) {
  const drawImage = vi.fn(() => {
    if (options.drawFails) throw new Error("draw failed");
  });
  const getContext = vi.fn(() =>
    options.context === false
      ? null
      : ({ drawImage } as unknown as CanvasRenderingContext2D)
  );
  const toBlob = vi.fn(
    (callback: BlobCallback, mimeType?: string, _quality?: number) => {
      if (mimeType === "image/webp") {
        callback(
          options.webpBlob === undefined
            ? makeBlob(80, "image/webp")
            : options.webpBlob
        );
      } else {
        callback(
          options.jpegBlob === undefined
            ? makeBlob(90, "image/jpeg")
            : options.jpegBlob
        );
      }
    }
  );
  const canvas = {
    width: 0,
    height: 0,
    getContext,
    toBlob,
  } as unknown as HTMLCanvasElement;
  const createElement = vi.fn(() => canvas);
  vi.stubGlobal("document", { createElement });
  return { canvas, createElement, drawImage, getContext, toBlob };
}

describe("product image upload dimensions", () => {
  it("keeps small dimensions and never enlarges them", () => {
    expect(getProductImageDimensions(800, 400)).toEqual({
      width: 800,
      height: 400,
    });
    expect(getProductImageDimensions(80, 40)).toEqual({
      width: 80,
      height: 40,
    });
  });

  it("fits large images within 1600 pixels while retaining their aspect ratio", () => {
    expect(getProductImageDimensions(3200, 1600)).toEqual({
      width: 1600,
      height: 800,
    });
    expect(getProductImageDimensions(3000, 2000)).toEqual({
      width: 1600,
      height: 1067,
    });
  });

  it.each([
    { width: 0, height: 100, maxEdge: 1600 },
    { width: 100, height: 0, maxEdge: 1600 },
    { width: -1, height: 10, maxEdge: 1600 },
    { width: 1.5, height: 2, maxEdge: 1600 },
    { width: 10, height: 10, maxEdge: 0 },
  ])(
    "rejects invalid dimensions $width × $height",
    ({ width, height, maxEdge }) => {
      expect(() => getProductImageDimensions(width, height, maxEdge)).toThrow(
        RangeError
      );
    }
  );
});

describe("prepareProductImageUpload", () => {
  it.each([
    ["image/gif", 100],
    ["image/jpeg", 0],
    ["image/png", 5 * 1024 * 1024 + 1],
  ])(
    "rejects unsupported or invalid input (%s, %i bytes)",
    async (type, size) => {
      const urls = installObjectUrls();
      await expect(
        prepareProductImageUpload(makeFile(size, type))
      ).rejects.toMatchObject({
        code: "fileInvalid",
      });
      expect(urls.createObjectURL).not.toHaveBeenCalled();
    }
  );

  it("re-encodes to bounded WebP and releases its temporary object URL", async () => {
    installImage();
    const urls = installObjectUrls();
    const canvas = installCanvas();
    const source = makeFile(500, "image/png", "catalog.photo.png");

    const result = await prepareProductImageUpload(source);

    expect(result).toBeInstanceOf(File);
    expect(result).not.toBe(source);
    expect(result.type).toBe("image/webp");
    expect(result.name).toBe("catalog.photo.webp");
    expect(result.lastModified).toBe(source.lastModified);
    expect(result.size).toBe(80);
    expect(canvas.canvas.width).toBe(1600);
    expect(canvas.canvas.height).toBe(800);
    expect(canvas.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      0,
      0,
      1600,
      800
    );
    expect(canvas.toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      "image/webp",
      0.78
    );
    expect(urls.revokeObjectURL).toHaveBeenCalledWith("blob:product-image");
  });

  it("uses JPEG when a WebP request is unsupported by canvas", async () => {
    installImage({ width: 1000, height: 500 });
    installObjectUrls();
    const canvas = installCanvas({
      webpBlob: makeBlob(50, "image/png"),
      jpegBlob: makeBlob(60, "image/jpeg"),
    });

    const result = await prepareProductImageUpload(
      makeFile(500, "image/webp", "product.source.webp")
    );

    expect(result.type).toBe("image/jpeg");
    expect(result.name).toBe("product.source.jpg");
    expect(result.size).toBe(60);
    expect(canvas.toBlob).toHaveBeenNthCalledWith(
      1,
      expect.any(Function),
      "image/webp",
      0.78
    );
    expect(canvas.toBlob).toHaveBeenNthCalledWith(
      2,
      expect.any(Function),
      "image/jpeg",
      0.78
    );
  });

  it("returns the original file when re-encoding does not reduce its size", async () => {
    installImage({ width: 800, height: 400 });
    installObjectUrls();
    installCanvas({ webpBlob: makeBlob(500, "image/webp") });
    const source = makeFile(500);

    await expect(prepareProductImageUpload(source)).resolves.toBe(source);
  });

  it("rejects an overlarge decoded image before allocating a canvas", async () => {
    installImage({ width: 5001, height: 5000 });
    const urls = installObjectUrls();
    const canvas = installCanvas();

    await expect(prepareProductImageUpload(makeFile())).rejects.toMatchObject({
      code: "fileInvalid",
    });
    expect(canvas.createElement).not.toHaveBeenCalled();
    expect(urls.revokeObjectURL).toHaveBeenCalledWith("blob:product-image");
  });

  it("rejects failed image decoding and still releases its object URL", async () => {
    installImage({ fails: true });
    const urls = installObjectUrls();
    installCanvas();

    await expect(prepareProductImageUpload(makeFile())).rejects.toMatchObject({
      code: "fileInvalid",
    });
    expect(urls.revokeObjectURL).toHaveBeenCalledWith("blob:product-image");
  });

  it("rejects canvas setup and encoding errors as image errors", async () => {
    installImage({ width: 800, height: 400 });
    const urls = installObjectUrls();
    installCanvas({ context: false });

    const error = await prepareProductImageUpload(makeFile()).catch(
      reason => reason
    );
    expect(error).toBeInstanceOf(ProductImageUploadError);
    expect(error).toMatchObject({ code: "imageError" });
    expect(urls.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it("rejects failed encoding rather than returning malformed output", async () => {
    installImage({ width: 800, height: 400 });
    const urls = installObjectUrls();
    installCanvas({ webpBlob: null });

    await expect(prepareProductImageUpload(makeFile())).rejects.toMatchObject({
      code: "imageError",
    });
    expect(urls.revokeObjectURL).toHaveBeenCalledWith("blob:product-image");
  });
});
