"use client";

import { Brand } from "@/components/brand";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { useScrolledAway } from "@/lib/motion/use-scrolled-away";
import { cn } from "@/lib/utils";
import { TryDemo } from "./try-demo";

const SECTIONS = [
  { id: "how", name: "How it works" },
  { id: "wont", name: "What it won't do" },
  { id: "meas", name: "Measurements" },
  { id: "faq", name: "Questions" },
];

/** Beside the page, or a bar above it that makes room while somebody reads on. */
export function SiteRail() {
  const isAway = useScrolledAway();
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-15 items-center justify-between gap-4 border-b border-hairline bg-paper px-4 transition-transform duration-350 ease-out focus-within:translate-y-0",
        "lg:h-dvh lg:flex-col lg:items-stretch lg:justify-start lg:gap-7 lg:border-r lg:border-b-0 lg:p-5 xl:p-7",
        isAway && "max-lg:-translate-y-full",
      )}
    >
      <Brand className="max-[359px]:text-[1.125rem]" />
      <nav aria-label="On this page" className="grid justify-items-start max-lg:hidden">
        {SECTIONS.map(({ id, name }) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center font-medium no-underline">
            <span className="draws-line">{name}</span>
          </a>
        ))}
      </nav>
      <TryDemo isCompact />
      <div className="mt-auto grid justify-items-start max-lg:hidden">
        <MotionToggle />
        <p className="text-small text-caption">Loom &amp; Lane is a demo store. Orders and customers are made up.</p>
      </div>
    </header>
  );
}
