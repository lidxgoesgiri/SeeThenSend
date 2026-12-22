import type { Schema } from "./api/client";

const LONG_SIDE = 1600;
const SHORT_SIDE = 400;

type Size = { width: number; height: number };

/** The size a photo is sent in, or null when its short side would end up below what the try-on needs. */
export function fit(width: number, height: number): Size | null {
  const scale = Math.min(1, LONG_SIDE / Math.max(width, height));
  const size = { width: Math.round(width * scale), height: Math.round(height * scale) };
  return Math.min(size.width, size.height) < SHORT_SIDE ? null : size;
}

export type PreparedPhoto = { blob: Blob } | { problem: Schema<"Problem">["type"] };

/** Turns a photo upright, makes it smaller and leaves its metadata, the location included, on the device. */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { problem: "/problems/unsupported-image" };
  }
  const size = fit(bitmap.width, bitmap.height);
  if (!size) {
    bitmap.close();
    return { problem: "/problems/photo-too-small" };
  }

  const canvas = Object.assign(document.createElement("canvas"), size);
  const context = canvas.getContext("2d");
  if (!context) return { problem: "/problems/unsupported-image" };
  // JPEG has no transparency; without this a transparent PNG turns black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  return blob ? { blob } : { problem: "/problems/unsupported-image" };
}
