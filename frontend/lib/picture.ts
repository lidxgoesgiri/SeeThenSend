import type { Schema } from "./api/client";

const withoutQuery = (url: string) => url.split("?")[0];

/** Done when the picture can be drawn at once. */
export function load(url: string): Promise<void> {
  const image = new Image();
  image.src = url;
  return image.decode();
}

/** The address of a private picture is signed anew on every read. What stands before the `?` stays. */
export const isSamePicture = (a: Schema<"ImageRef">, b: Schema<"ImageRef">) => withoutQuery(a.url) === withoutQuery(b.url);
