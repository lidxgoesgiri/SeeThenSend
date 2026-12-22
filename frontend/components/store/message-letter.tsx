"use client";

import { useLayoutEffect, useRef } from "react";
import type { Schema } from "@/lib/api/client";
import { takeFocus } from "@/lib/focus";
import { play } from "@/lib/motion/play";
import { useBefore } from "@/lib/motion/use-before";
import { cn } from "@/lib/utils";

const ENVELOPE = "absolute bottom-0 h-(--tuck) w-[min(480px,94%)]";

type MessageLetterProps = {
  /** Undefined while there is none, or while it is read again. */
  message: Schema<"Message"> | undefined;
  isWritten: boolean;
  /** Written just now, on this very page. */
  isFresh: boolean;
};

/**
 * The message to the shopper: an empty sheet in its envelope, then a letter on top of it. The sheet is as tall as the
 * text will be, so that nothing below it moves.
 */
export function MessageLetter({ message, isWritten, isFresh }: MessageLetterProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const [before] = useBefore(isWritten, Object.is);

  useLayoutEffect(() => {
    if (before !== false) return;
    const rise = [{ transform: "translateY(76%)" }, { transform: "none" }];
    void play(sheet.current, rise, { duration: 620, curve: "rise" });
  }, [before]);

  return (
    <div className="relative grid grid-cols-1 justify-items-center overflow-hidden bg-ground pt-3.5 [--tuck:64px] short:pt-2.5 short:[--tuck:48px]">
      <div className={cn(ENVELOPE, "border border-ink bg-hairline")} />
      <div
        ref={sheet}
        data-slot="letter"
        className={cn(
          "relative min-h-[calc(var(--tuck)+139px)] w-[min(420px,84%)] border border-ink bg-paper px-4.5 pt-3.5 pb-(--tuck) text-small @sm:min-h-[calc(var(--tuck)+118px)] @md:min-h-[calc(var(--tuck)+98px)]",
          !isWritten && "translate-y-[76%]",
        )}
      >
        {message && <Letter message={message} isFresh={isFresh} />}
      </div>
      <svg viewBox="0 0 480 84" preserveAspectRatio="none" aria-hidden className={cn(ENVELOPE, "stroke-ink")}>
        <path d="M0 0 240 58 480 0V84H0Z" stroke="none" className="fill-paper" />
        <path
          d="M.5 84V0L240 58 479.5 0V84M0 84 190 46M480 84 290 46"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** The link is cut off for the eye only: whoever copies the text gets all of it. */
function Letter({ message: { text, shopper_url }, isFresh }: Pick<Required<MessageLetterProps>, "isFresh"> & { message: Schema<"Message"> }) {
  const [before, after] = text.split(shopper_url);
  return (
    <p tabIndex={-1} ref={isFresh ? takeFocus : undefined}>
      {before}
      <span className="block truncate font-bold">{shopper_url}</span>
      {after}
    </p>
  );
}
