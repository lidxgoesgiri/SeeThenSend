"use client";

import { useEffectEvent, useLayoutEffect, useRef } from "react";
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

export const tapeOf = (look: Look) => cn("px-4 py-2 text-label leading-snug", LOOK[look]);
/** From the left, over whatever is there. */
export const PULL = [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }];

type HoldTapeProps = Status & {
  /** The parcel turns up on a screen that somebody is looking at. */
  isNew?: boolean;
};

/** The line around the parcel. When the order changes, the new tape is pulled over the old one. */
export function HoldTape({ look, text, isNew = false }: HoldTapeProps) {
  const [before, forget] = useBefore<Status>({ look, text }, isSameStatus);
  const tape = useRef<HTMLParagraphElement>(null);

  const pull = useEffectEvent(() => void play(tape.current, PULL, { duration: 420 }).then((last) => last && forget()));
  const arrive = useEffectEvent(() => isNew && pull());
  useLayoutEffect(() => void arrive(), []);
  useLayoutEffect(() => {
    if (before) pull();
  }, [before]);

  return (
    <div className="relative">
      {before && (
        <p aria-hidden className={cn(tapeOf(before.look), "absolute inset-0 overflow-hidden")}>
          {before.text}
        </p>
      )}
      <p ref={tape} role="status" data-slot="tape" className={cn(tapeOf(look), "relative")}>
        {text}
      </p>
    </div>
  );
}
