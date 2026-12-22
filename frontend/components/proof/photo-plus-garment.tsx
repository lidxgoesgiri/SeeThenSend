"use client";

import { Plus } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import type { Schema } from "@/lib/api/client";
import { play } from "@/lib/motion/play";
import { cn } from "@/lib/utils";
import { Picture } from "./picture";

type PhotoPlusGarmentProps = {
  /** Only the browser that sent it has it; the server never gives a photo back. */
  photoUrl: string | null;
  garment: Schema<"ImageRef"> | undefined;
  colour: string;
  /** It was just sent, on this very page. */
  isFresh: boolean;
  /** How often the service has said that it is still at work. */
  answers: number;
};

/** What a preview is made of, while it is being made. */
export function PhotoPlusGarment({ photoUrl, garment, colour, isFresh, answers }: PhotoPlusGarmentProps) {
  const cloth = useRef<HTMLElement>(null);
  const plus = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const drawnAt = useRef({ isFresh, answers });

  useLayoutEffect(() => {
    if (!drawnAt.current.isFresh) return;
    const comeOut = [{ transform: "translateX(-124%) scale(0.72)" }, { transform: "none" }];
    void play(cloth.current, comeOut, { duration: 620, curve: "turn" });
    const turnIn = [{ transform: "scale(0) rotate(-90deg)" }, { transform: "none" }];
    void play(plus.current, turnIn, { duration: 260, delay: 380 });
  }, []);

  // One line per answer: it means "just checked", not "this far along".
  useLayoutEffect(() => {
    if (answers === drawnAt.current.answers) return;
    const pass = [
      { transform: "translateY(-100%)", opacity: 1 },
      { transform: "none", opacity: 1 },
    ];
    void play(line.current, pass, { duration: 900, curve: "linear" });
  }, [answers]);

  return (
    <div className="absolute inset-0 overflow-clip">
      <div className={cn("absolute inset-x-5 inset-y-6 grid gap-1.5", photoUrl && "grid-cols-[1fr_--spacing(8)_1fr]")}>
        {photoUrl && (
          <>
            <Half caption="Your photo" className="z-1">
              <Picture image={{ url: photoUrl, alt: "Your photo" }} />
            </Half>
            <span ref={plus} data-slot="making-plus" className="place-self-center">
              <Plus aria-hidden strokeWidth={3} className="size-7" />
            </span>
          </>
        )}
        <Half ref={cloth} slot="making-garment" caption={colour} className={cn(!photoUrl && "mx-auto w-1/2")}>
          {garment && <Picture image={garment} />}
        </Half>
      </div>
      <span
        ref={line}
        data-slot="making-line"
        className="pointer-events-none absolute inset-0 z-2 border-b-3 border-ink opacity-0"
      />
    </div>
  );
}

type HalfProps = { ref?: Ref<HTMLElement>; slot?: string; caption: string; className?: string; children: ReactNode };

const Half = ({ ref, slot, caption, className, children }: HalfProps) => (
  <figure ref={ref} data-slot={slot} className={cn("flex min-w-0 flex-col bg-paper", className)}>
    <div className="relative m-2 mb-0 flex-1">{children}</div>
    <figcaption className="px-2.5 py-2 text-small font-semibold">{caption}</figcaption>
  </figure>
);
