"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Look, Status } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { cn } from "@/lib/utils";

const LOOK = {
  turn: "bg-hold px-2.5 py-2 text-ink",
  waiting: "border-2 border-dashed border-hold bg-paper px-2 py-1.5 text-ink",
  sent: "bg-ink px-2.5 py-2 text-paper",
  stopped: "border border-ink bg-paper px-2.25 py-1.75 text-ink",
} satisfies Record<Look, string>;

type StatusTagProps = Status & {
  /** How long the answer is on the phone before the store's side turns. */
  delay?: number;
  className?: string;
};

function Face({ look, text }: Status) {
  return (
    <span className={cn("inline-flex items-center justify-center text-label whitespace-nowrap", LOOK[look])}>{text}</span>
  );
}

/** A status that changes while it is on screen turns over; the old one is on its back. */
export function StatusTag({ look, text, delay = 0, className }: StatusTagProps) {
  const [front, setFront] = useState<Status>({ look, text });
  const [back, setBack] = useState<Status | null>(null);
  const card = useRef<HTMLSpanElement>(null);

  if (front.text !== text || front.look !== look) {
    setBack(front);
    setFront({ look, text });
  }

  useLayoutEffect(() => {
    if (!back) return;
    const turn = [{ transform: "rotateY(-180deg)" }, { transform: "rotateY(0)" }];
    void play(card.current, turn, { duration: 420, delay, curve: "turn" }).then((last) => last && setBack(null));
  }, [back, delay]);

  return (
    <span className={cn("inline-grid perspective-[700px]", className)}>
      <span ref={card} className="inline-grid transform-3d *:backface-hidden *:[grid-area:1/1]">
        <Face {...front} />
        {back && (
          <span aria-hidden className="rotate-y-180 justify-self-stretch">
            <Face {...back} />
          </span>
        )}
      </span>
    </span>
  );
}
