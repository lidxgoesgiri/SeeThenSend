"use client";

import { useEffectEvent, useLayoutEffect, useRef } from "react";
import { play } from "@/lib/motion/play";
import { cn, pause } from "@/lib/utils";

const FLAP =
  "absolute inset-y-0 w-1/2 bg-ink after:absolute after:inset-3 after:border-2 after:border-dashed after:border-hold";

type ParcelFlapsProps = { onOpened: () => void };

/** Lies closed over the picture of the frame it stands in, and opens once as soon as there is something to see. */
export function ParcelFlaps({ onOpened }: ParcelFlapsProps) {
  const left = useRef<HTMLSpanElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  const opened = useEffectEvent(onOpened);

  useLayoutEffect(() => {
    let isHere = true;
    const frame = left.current?.closest("[data-slot=proof]");

    async function open() {
      // A picture that does not come must not keep the parcel shut.
      await Promise.race([frame?.querySelector("img")?.decode().catch(() => undefined), pause(3000)]);
      if (!isHere || !left.current || !right.current) return;
      left.current.style.transform = "rotateY(-112deg)";
      right.current.style.transform = "rotateY(112deg)";
      const shut = { transform: "rotateY(0)" };
      // Larger than its frame at first, so it must not be seen before its turn.
      const settle = [{ transform: "scale(1.12)", opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: "none" }];
      await Promise.all([
        play(left.current, [shut, { transform: "rotateY(-112deg)" }], { duration: 900, delay: 60, curve: "fold" }),
        play(right.current, [shut, { transform: "rotateY(112deg)" }], { duration: 860, delay: 140, curve: "fold" }),
        play(frame?.querySelector("[data-slot=edge]") ?? null, settle, { duration: 300, delay: 640 }),
      ]);
      if (isHere) opened();
    }

    void open();
    return () => {
      isHere = false;
    };
  }, []);

  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 perspective-[1100px]">
      <span ref={left} data-slot="flap-left" className={cn(FLAP, "left-0 origin-left")} />
      <span ref={right} data-slot="flap-right" className={cn(FLAP, "right-0 origin-right")} />
    </span>
  );
}
