"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { labelOf } from "@/components/proof/status-tag";
import type { Status } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { cn } from "@/lib/utils";

const FALL = [
  { transform: "scale(2.3) rotate(-28deg)", opacity: 0 },
  { opacity: 1, offset: 0.55 },
  { transform: "none", opacity: 1 },
];
const GIVE_WAY = [{ transform: "none" }, { transform: "scale(0.985)", offset: 0.35 }, { transform: "none" }];

type ReceiptProps = {
  stamp: Status | null;
  text: string;
  /** Answered just now, on this very page: the stamp comes down. After an earlier answer it lies there already. */
  isFresh: boolean;
  children: ReactNode;
};

export function Receipt({ stamp, text, isFresh, children }: ReceiptProps) {
  const paper = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!isFresh || !mark.current) return;
    void play(mark.current, FALL, { duration: 360, delay: 220, curve: "slam" });
    void play(paper.current, GIVE_WAY, { duration: 140, delay: 570 });
  }, [isFresh]);

  return (
    <div
      ref={paper}
      data-slot="receipt"
      className="grid grid-cols-1 justify-items-start gap-3 border-t border-hairline bg-paper px-4 py-4"
    >
      {stamp && (
        <span ref={mark} data-slot="stamp" className={cn(labelOf(stamp.look), "origin-[20%_50%]")}>
          {stamp.text}
        </span>
      )}
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
