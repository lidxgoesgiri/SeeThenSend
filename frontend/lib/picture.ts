import type { Schema } from "./api/client";

const withoutQuery = (url: string) => url.split("?")[0];

/** The address of a private picture is signed anew on every read. What stands before the `?` stays. */
export const isSamePicture = (a: Schema<"ImageRef">, b: Schema<"ImageRef">) => withoutQuery(a.url) === withoutQuery(b.url);
