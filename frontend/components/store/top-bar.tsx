"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionToggle } from "@/components/motion/motion-toggle";

export function TopBar() {
  const isBoard = usePathname().startsWith("/store");
  return (
    <header className="border-b border-hairline bg-paper">
      <div className="mx-auto flex h-14 max-w-400 items-center gap-7 px-4 lg:px-6">
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <Link href="/" aria-label="SeeThenSend, the start page" className="-m-3 grid size-11 place-items-center">
            <span className="size-5 border-2 border-dashed border-hold" />
          </Link>
          <p className="text-lead font-extrabold tracking-tight">
            Loom &amp; Lane <span className="text-small font-normal tracking-normal text-caption">demo store</span>
          </p>
        </div>
        <nav aria-label="Store">
          <Link
            href="/store"
            aria-current={isBoard ? "page" : undefined}
            className="inline-flex min-h-11 items-center no-underline aria-[current]:font-bold"
          >
            Orders
          </Link>
        </nav>
        <MotionToggle className="ml-auto max-md:hidden" />
      </div>
    </header>
  );
}
