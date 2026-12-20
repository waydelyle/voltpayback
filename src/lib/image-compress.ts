/**
 * Client-side photo downscaling for the quote auditor.
 *
 * Phone photos are routinely 4–12 MB, well over what the audit endpoint accepts. Instead of
 * rejecting them, the image is redrawn on a canvas no larger than 1568 px on its long edge and
 * re-encoded as JPEG. Re-encoding also drops embedded metadata such as GPS location; the rare
 * fallback that sends a small original untouched (when the browser cannot redraw it) does not.
 */

export const MAX_IMAGE_EDGE_PX = 1568;
/** Kept under the audit endpoint's 3.15 MB decoded-image cap. */
export const MAX_COMPRESSED_BYTES = 2_800_000;
/** Largest source file we will try to decode in the browser. */
export const MAX_SOURCE_BYTES = 40_000_000;
/** Shorter than any real image header; the audit endpoint needs 12 bytes to sniff the type. */
export const MIN_SOURCE_BYTES = 12;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const QUALITY_STEPS = [0.86, 0.74, 0.6] as const;
const MAX_SHRINK_PASSES = 4;

export interface ImageSize {
  width: number;
  height: number;
}

export interface CompressedImage {
  base64: string;
  mediaType: string;
  bytes: number;
  originalBytes: number;
  width: number;
  height: number;
  /** False when the browser could not redraw the image and the original file is used as-is. */
  recompressed: boolean;
}

export type ImageCompressErrorCode = "unsupported-type" | "too-large" | "empty" | "decode-failed";

export class ImageCompressError extends Error {
  readonly code: ImageCompressErrorCode;
  constructor(code: ImageCompressErrorCode, message: string) {
    super(message);
    this.name = "ImageCompressError";
    this.code = code;
  }
}

export interface DecodedImage extends ImageSize {
  /** Draws the image at the requested size and returns the encoded JPEG. */
  encodeJpeg(size: ImageSize, quality: number): Promise<Blob>;
  release(): void;
}

export interface ImageCodec {
  decode(file: Blob): Promise<DecodedImage>;
  toBase64(blob: Blob): Promise<string>;
}

/** Fits a size inside `maxEdge` on its longest side without ever enlarging it. */
export function computeDownscaledSize(width: number, height: number, maxEdge = MAX_IMAGE_EDGE_PX): ImageSize {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    return { width: 1, height: 1 };
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** One-line status shown beside the attached photo. */
export function describeCompression(image: CompressedImage): string {
  if (!image.recompressed) return `Attached at original size (${formatBytes(image.bytes)}).`;
  const dims = `${image.width} × ${image.height} px`;
  if (image.bytes < image.originalBytes) {
    return `Resized on your device: ${formatBytes(image.originalBytes)} → ${formatBytes(image.bytes)} (${dims}).`;
  }
  return `Prepared on your device: ${formatBytes(image.bytes)} (${dims}).`;
}

function readAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const comma = dataUrl.indexOf(",");
      if (comma === -1) reject(new Error("read failed"));
      else resolve(dataUrl.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(file: Blob): Promise<{ image: HTMLImageElement; release: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, release: () => URL.revokeObjectURL(url) });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode failed"));
    };
    image.src = url;
  });
}

/** Canvas-backed codec. Only call in the browser. */
export const browserImageCodec: ImageCodec = {
  async decode(file) {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    let release: () => void;

    let bitmap: ImageBitmap | null = null;
    if (typeof createImageBitmap === "function") {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch {
        bitmap = null;
      }
    }
    if (bitmap) {
      const held = bitmap;
      source = held;
      width = held.width;
      height = held.height;
      release = () => held.close();
    } else {
      const loaded = await loadImageElement(file);
      source = loaded.image;
      width = loaded.image.naturalWidth;
      height = loaded.image.naturalHeight;
      release = loaded.release;
    }
    if (width < 1 || height < 1) {
      release();
      throw new Error("decode failed");
    }

    return {
      width,
      height,
      release,
      encodeJpeg(size, quality) {
        const canvas = document.createElement("canvas");
        // Release the backing store promptly on every path; mobile Safari caps total canvas memory.
        const freeCanvas = () => {
          canvas.width = 0;
          canvas.height = 0;
        };
        return new Promise<Blob>((resolve, reject) => {
          try {
            canvas.width = size.width;
            canvas.height = size.height;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("canvas unavailable");
            // JPEG has no alpha channel: flatten transparent screenshots onto white, not black.
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, size.width, size.height);
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(source, 0, 0, size.width, size.height);
            canvas.toBlob(
              (blob) => {
                freeCanvas();
                if (blob && blob.size > 0 && blob.type === "image/jpeg") resolve(blob);
                else reject(new Error("encode failed"));
              },
              "image/jpeg",
              quality,
            );
          } catch (err) {
            freeCanvas();
            reject(err instanceof Error ? err : new Error("encode failed"));
          }
        });
      },
    };
  },
  toBase64: readAsBase64,
};

/**
 * Downscales and JPEG-encodes a photo so it fits the audit endpoint.
 * Throws `ImageCompressError` with a message that is safe to show to the user.
 */
export async function compressImageForUpload(
  file: Blob,
  codec: ImageCodec = browserImageCodec,
): Promise<CompressedImage> {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageCompressError(
      "unsupported-type",
      "Please upload a JPEG, PNG, or WebP photo or screenshot. For a PDF proposal, screenshot the pricing page and upload that.",
    );
  }
  if (file.size < MIN_SOURCE_BYTES) {
    throw new ImageCompressError(
      "empty",
      "That file is empty or incomplete. Choose a different photo or screenshot of the pricing page.",
    );
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImageCompressError(
      "too-large",
      `That file is ${formatBytes(file.size)}, which is too large to resize in the browser. Take a screenshot of the pricing page instead.`,
    );
  }

  let decoded: DecodedImage | null = null;
  try {
    decoded = await codec.decode(file);
    let size = computeDownscaledSize(decoded.width, decoded.height);
    for (let pass = 0; pass <= MAX_SHRINK_PASSES; pass += 1) {
      for (const quality of QUALITY_STEPS) {
        const blob = await decoded.encodeJpeg(size, quality);
        if (blob.size <= MAX_COMPRESSED_BYTES) {
          return {
            base64: await codec.toBase64(blob),
            mediaType: "image/jpeg",
            bytes: blob.size,
            originalBytes: file.size,
            width: size.width,
            height: size.height,
            recompressed: true,
          };
        }
      }
      size = computeDownscaledSize(size.width, size.height, Math.round(Math.max(size.width, size.height) * 0.75));
    }
  } catch {
    // Fall through to the original-file path below.
  } finally {
    decoded?.release();
  }

  // The browser could not redraw the image. A small original can still be sent untouched.
  if (file.size <= MAX_COMPRESSED_BYTES) {
    try {
      const base64 = await codec.toBase64(file);
      if (!base64) throw new Error("empty read");
      return {
        base64,
        mediaType: file.type,
        bytes: file.size,
        originalBytes: file.size,
        width: 0,
        height: 0,
        recompressed: false,
      };
    } catch {
      // Reported below.
    }
  }
  throw new ImageCompressError(
    "decode-failed",
    "We couldn't read that image on this device. Try a screenshot of the pricing page, or paste the quote details as text.",
  );
}
