"use client";

import { useLayoutEffect } from "react";
import { applyMotion } from "@/lib/motion/preference";

/** React's development remount clears what the script in the head set on <html>. In production this changes nothing. */
export function MotionRoot() {
  useLayoutEffect(applyMotion, []);
  return null;
}
