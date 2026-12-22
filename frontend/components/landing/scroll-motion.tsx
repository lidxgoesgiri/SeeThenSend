"use client";

import { useEnter } from "@/lib/motion/use-enter";
import { useSmoothWheel } from "@/lib/motion/use-smooth-wheel";

/** What needs a script to move with the page. The scenes themselves are CSS. */
export function ScrollMotion() {
  useSmoothWheel();
  useEnter();
  return null;
}
