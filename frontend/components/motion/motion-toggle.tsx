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
        "group inline-flex min-h-11 items-center gap-2.5 text-small font-medium motion-reduce:hidden",
        className,
      )}
    >
      Motion
      <span
        aria-hidden
        className="h-5 w-9 border-2 border-current p-0.5 transition-colors duration-200 group-aria-checked:bg-current"
      >
        {/* It is all border, because that is what high contrast keeps. */}
        <span className="block size-3 border-6 border-current transition duration-200 ease-out group-aria-checked:translate-x-4 group-aria-checked:border-paper in-[.on-ink]:group-aria-checked:border-ink" />
      </span>
    </button>
  );
}
