"use client";

import { useLayoutEffect, useRef } from "react";
import type { Look, Status } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { useBefore } from "@/lib/motion/use-before";
import { cn } from "@/lib/utils";
import { isSameStatus } from "./status-tag";

const LOOK = {
  turn: "bg-hold text-ink",
  waiting: "bg-paper text-ink inset-ring-2 inset-ring-hold",
  sent: "bg-ink text-paper",
  stopped: "bg-paper text-ink inset-ring inset-ring-ink",
} satisfies Record<Look, string>;

const strip = (look: Look) => cn("px-4 py-2 text-label leading-snug", LOOK[look]);

/** The line around the parcel. When the order changes, the new tape is pulled over the old one. */
export function HoldTape({ look, text }: Status) {
  const [before, forget] = useBefore<Status>({ look, text }, isSameStatus);
  const tape = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    if (!before) return;
    const pull = [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }];
    void play(tape.current, pull, { duration: 420 }).then((last) => last && forget());
  }, [before, forget]);

  return (
    <div className="relative">
      {before && (
        <p aria-hidden className={cn(strip(before.look), "absolute inset-0 overflow-hidden")}>
          {before.text}
        </p>
      )}
      <p ref={tape} role="status" data-slot="tape" className={cn(strip(look), "relative")}>
        {text}
      </p>
    </div>
  );
}
