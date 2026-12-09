const maxInputBytes = 5 * 1024 * 1024;
const maxImageEdge = 1600;
const maxDecodedPixels = 25_000_000;
const outputQuality = 0.78;

export type ProductImageUploadErrorCode = "fileInvalid" | "imageError";

/** An image preparation error that the caller can map to its admin UI state. */
export class ProductImageUploadError extends Error {
  constructor(
    readonly code: ProductImageUploadErrorCode,
    message: string
  ) {
    super(message);
    this.name = "ProductImageUploadError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Return integer canvas dimensions that fit within maxEdge without upscaling. */
export function getProductImageDimensions(
  width: number,
  height: number,
  maxEdge = maxImageEdge
): { width: number; height: number } {
  if (
    !Number.isInteger(width) ||
    width <= 0 ||
    !Number.isInteger(height) ||
    height <= 0 ||
    !Number.isInteger(maxEdge) ||
    maxEdge <= 0
  ) {
    throw new RangeError(
      "Image dimensions and maximum edge must be positive integers."
    );
  }

  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function uploadError(
  code: ProductImageUploadErrorCode,
  message: string
): ProductImageUploadError {
  return new ProductImageUploadError(code, message);
}

function validateInput(file: File): void {
  if (
    !file ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    !Number.isFinite(file.size) ||
    file.size <= 0 ||
    file.size > maxInputBytes
  ) {
    throw uploadError(
      "fileInvalid",
      "Choose a non-empty JPEG, PNG, or WebP image no larger than 5 MiB."
    );
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    let image: HTMLImageElement;
    try {
      image = new Image();
    } catch {
      reject(
        uploadError(
          "imageError",
          "This browser could not open the selected image."
        )
      );
      return;
    }

    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        uploadError(
          "fileInvalid",
          "The selected file is not a decodable image."
        )
      );
    try {
      image.src = url;
    } catch {
      reject(
        uploadError(
          "fileInvalid",
          "The selected file is not a decodable image."
        )
      );
    }
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: "image/webp" | "image/jpeg"
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== "function") {
      reject(
        uploadError(
          "imageError",
          "This browser cannot encode the selected image."
        )
      );
      return;
    }

    try {
      canvas.toBlob(
        blob => {
          if (!blob || blob.size <= 0) {
            reject(
              uploadError(
                "imageError",
                "The selected image could not be encoded."
              )
            );
            return;
          }
          resolve(blob);
        },
        mimeType,
        outputQuality
      );
    } catch {
      reject(
        uploadError("imageError", "The selected image could not be encoded.")
      );
    }
  });
}

function outputName(name: string, extension: "webp" | "jpg"): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${stem}.${extension}`;
}

function makeOutputFile(file: File, blob: Blob, mimeType: string): File {
  const isWebp = mimeType === "image/webp";
  return new File([blob], outputName(file.name, isWebp ? "webp" : "jpg"), {
    type: mimeType,
    lastModified: file.lastModified,
  });
}

/** Decode, bound, resize, and re-encode a locally selected product image. */
export async function prepareProductImageUpload(file: File): Promise<File> {
  validateInput(file);

  let objectUrl: string;
  try {
    objectUrl = URL.createObjectURL(file);
  } catch {
    throw uploadError(
      "imageError",
      "This browser could not open the selected image."
    );
  }

  try {
    const image = await loadImage(objectUrl);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (
      !Number.isInteger(width) ||
      width <= 0 ||
      !Number.isInteger(height) ||
      height <= 0 ||
      width * height > maxDecodedPixels
    ) {
      throw uploadError(
        "fileInvalid",
        "The image dimensions are invalid or too large to process."
      );
    }

    const dimensions = getProductImageDimensions(width, height);
    let canvas: HTMLCanvasElement;
    let context: CanvasRenderingContext2D | null;
    try {
      canvas = document.createElement("canvas");
      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      context = canvas.getContext("2d");
    } catch {
      throw uploadError(
        "imageError",
        "This browser could not prepare the selected image."
      );
    }
    if (!context) {
      throw uploadError(
        "imageError",
        "This browser could not prepare the selected image."
      );
    }

    try {
      context.drawImage(image, 0, 0, dimensions.width, dimensions.height);
    } catch {
      throw uploadError(
        "imageError",
        "This browser could not prepare the selected image."
      );
    }

    const webp = await encodeCanvas(canvas, "image/webp");
    let outputBlob: Blob;
    let mimeType: "image/webp" | "image/jpeg";
    if (webp.type.toLowerCase() === "image/webp") {
      outputBlob = webp;
      mimeType = "image/webp";
    } else {
      // Browsers without WebP canvas support commonly return PNG for a WebP request.
      outputBlob = await encodeCanvas(canvas, "image/jpeg");
      if (outputBlob.type.toLowerCase() !== "image/jpeg") {
        throw uploadError(
          "imageError",
          "This browser could not encode the image as WebP or JPEG."
        );
      }
      mimeType = "image/jpeg";
    }

    // Keep the original when recompression would increase the upload or save no bytes.
    if (outputBlob.size >= file.size) return file;
    return makeOutputFile(file, outputBlob, mimeType);
  } finally {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // Releasing a temporary preview URL must not mask the preparation result.
    }
  }
}
