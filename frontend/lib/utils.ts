import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Our type scale. Without these names `text-small` would be taken for a colour and dropped next to `text-caption`.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["display", "section", "screen", "lead", "body", "small", "label"] } },
});

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Joins class names; when two say something about the same property, the last one wins. */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
