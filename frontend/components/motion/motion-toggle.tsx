"use client";

import { useSyncExternalStore } from "react";
import { chooseMotion, isMotionChosen, onMotionChoice } from "@/lib/motion/preference";
import { cn } from "@/lib/utils";

type MotionToggleProps = { className?: string };

/** Not shown when the device itself asks for less motion: then there is nothing to switch. */
export function MotionToggle({ className }: MotionToggleProps) {
  const on = useSyncExternalStore(onMotionChoice, isMotionChosen, () => true);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => chooseMotion(!on)}
      className={cn(
        "min-h-11 text-small font-medium underline underline-offset-4 motion-reduce:hidden",
        className,
      )}
    >
      Motion <span aria-hidden>{on ? "on" : "off"}</span>
    </button>
  );
}
