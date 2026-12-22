"use client";

import "@/styles/site-bar.css";
import { Menu } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { Brand } from "@/components/brand";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { Button } from "@/components/ui/button";
import { useScrolledAway } from "@/lib/motion/use-scrolled-away";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { TryDemo } from "./landing/try-demo";

export type Section = { id: string; name: string };
type SiteBarProps = { sections: Section[] };

/** Above the page. It makes room while somebody reads on, and comes back as soon as they turn round. */
export function SiteBar({ sections }: SiteBarProps) {
  const isAway = useScrolledAway();
  // A menu that is open closes when the screen is turned and the bar has room for the links again.
  const hasRoom = useMedia("(min-width: 64rem)");
  const menu = useRef<HTMLDivElement>(null);
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-15 items-center gap-3 border-b border-hairline bg-paper px-(--side) transition-transform duration-350 ease-out focus-within:translate-y-0 lg:gap-6",
        isAway && "-translate-y-full",
      )}
    >
      {/* Loaded ahead, the start page would bring its large picture along. */}
      <Link href="/" prefetch={false} className="inline-flex min-h-11 min-w-11 items-center no-underline">
        <Brand className="max-sm:text-[1.125rem] max-[359px]:[&>span]:sr-only" />
      </Link>
      <div ref={menu} id="site-menu" popover={hasRoom ? undefined : "auto"} className="site-menu">
        <nav aria-label="On this page" className="flex max-lg:flex-col lg:gap-x-5 xl:ml-4 xl:gap-x-8">
          {sections.map(({ id, name }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={hasRoom ? undefined : () => menu.current?.hidePopover()}
              className="flex min-h-11 items-center whitespace-nowrap no-underline max-lg:min-h-16 max-lg:border-b max-lg:border-hairline max-lg:text-section lg:font-medium"
            >
              <span className="draws-line">{name}</span>
            </a>
          ))}
        </nav>
        <MotionToggle className="self-start lg:self-center" />
      </div>
      <div className="ml-auto flex items-center gap-2">
        <TryDemo isCompact />
        <Button
          variant="outline"
          size="small"
          popoverTarget="site-menu"
          aria-label="Menu"
          className="menu-button w-11 px-0 lg:hidden"
        >
          <Menu aria-hidden />
        </Button>
      </div>
    </header>
  );
}
