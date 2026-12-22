"use client";

import { useLayoutEffect, useRef } from "react";
import type { Look, Status } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { useBefore } from "@/lib/motion/use-before";
import { cn } from "@/lib/utils";

const LOOK = {
  turn: "bg-hold px-2.5 py-2 text-ink",
  waiting: "border-2 border-dashed border-hold bg-paper px-2 py-1.5 text-ink",
  sent: "bg-ink px-2.5 py-2 text-paper",
  stopped: "border border-ink bg-paper px-2.25 py-1.75 text-ink",
} satisfies Record<Look, string>;

export const labelOf = (look: Look) =>
  cn("inline-flex items-center justify-center text-label whitespace-nowrap", LOOK[look]);

export const isSameStatus = (a: Status, b: Status) => a.look === b.look && a.text === b.text;

type StatusTagProps = Status & {
  /** How long the answer is on the phone before the store's side turns. */
  delay?: number;
  className?: string;
};

/** A status that changes while it is on screen turns over; the old one is on its back. */
export function StatusTag({ look, text, delay = 0, className }: StatusTagProps) {
  const [before, forget] = useBefore<Status>({ look, text }, isSameStatus);
  const card = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!before) return;
    const turn = [{ transform: "rotateY(-180deg)" }, { transform: "rotateY(0)" }];
    void play(card.current, turn, { duration: 420, delay, curve: "turn" }).then((last) => last && forget());
  }, [before, delay, forget]);

  return (
    <span className={cn("inline-grid perspective-[700px]", className)}>
      <span
        ref={card}
        data-slot="status"
        className="inline-grid transform-3d *:backface-hidden *:[grid-area:1/1]"
      >
        <span className={labelOf(look)}>{text}</span>
        {before && (
          <span aria-hidden className="rotate-y-180 justify-self-stretch">
            <span className={labelOf(before.look)}>{before.text}</span>
          </span>
        )}
      </span>
    </span>
  );
}
