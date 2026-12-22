"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { labelOf } from "@/components/proof/status-tag";
import type { Status } from "@/lib/copy/orders";
import { dropStamp } from "@/lib/motion/stamp";
import { cn } from "@/lib/utils";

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
    if (isFresh && mark.current) dropStamp(mark.current, paper.current, 220);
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
