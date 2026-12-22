import type { CSSProperties } from "react";

/** Tells a scene's CSS which one of a row this is, and how many there are. */
export const order = (i?: number, n?: number) =>
  ({ ...(i !== undefined && { "--i": i }), ...(n !== undefined && { "--n": n }) }) as CSSProperties;
