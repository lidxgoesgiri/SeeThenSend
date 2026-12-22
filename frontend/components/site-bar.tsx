"use client";

import Link from "next/link";
import { Brand } from "@/components/brand";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { useScrolledAway } from "@/lib/motion/use-scrolled-away";
import { cn } from "@/lib/utils";
import { TryDemo } from "./landing/try-demo";

export type Section = { id: string; name: string };
type SiteBarProps = { sections: Section[] };

/** Above the page. It makes room while somebody reads on, and comes back as soon as they turn round. */
export function SiteBar({ sections }: SiteBarProps) {
  const isAway = useScrolledAway();
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-15 items-center gap-4 border-b border-hairline bg-paper px-(--side) transition-transform duration-350 ease-out focus-within:translate-y-0 lg:gap-6",
        isAway && "-translate-y-full",
      )}
    >
      {/* Loaded ahead, the start page would bring its large picture along. */}
      <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center no-underline">
        <Brand className="max-[359px]:text-[1.125rem]" />
      </Link>
      <nav aria-label="On this page" className="flex gap-x-6 max-lg:hidden xl:ml-4 xl:gap-x-8">
        {sections.map(({ id, name }) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center font-medium whitespace-nowrap no-underline">
            <span className="draws-line">{name}</span>
          </a>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-6">
        <MotionToggle className="whitespace-nowrap max-lg:hidden" />
        <TryDemo isCompact />
      </div>
    </header>
  );
}
