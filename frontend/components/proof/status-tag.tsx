"use client";

import { useLayoutEffect, useRef } from "react";
import type { Status } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { useBefore } from "@/lib/motion/use-before";
import { cn } from "@/lib/utils";
import { labelOf } from "./label";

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
