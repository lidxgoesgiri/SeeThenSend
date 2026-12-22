"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/brand";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { orderIn } from "@/lib/store";

const PAGES = [
  { href: "/store", name: "Orders" },
  { href: "/shop", name: "Shop" },
  { href: "/store/rules", name: "Rules" },
  { href: "/evidence", name: "Measurements" },
] as const;

export function TopBar() {
  const path = usePathname();
  const here = orderIn(path) ? "/store" : path;
  return (
    <header className="border-b border-hairline bg-paper">
      <div className="mx-auto flex max-w-400 flex-wrap items-center gap-x-7 px-4 lg:px-6">
        <div className="flex h-14 items-center gap-2.5 whitespace-nowrap">
          {/* Loaded ahead, the start page would bring its large picture along. */}
          <Link
            href="/"
            prefetch={false}
            aria-label="SeeThenSend, the start page"
            className="-mx-3 flex h-11 items-center gap-2 px-3 font-bold no-underline"
          >
            <LogoMark className="size-5" />
            <span className="max-lg:hidden">SeeThenSend</span>
          </Link>
          {/* Our mark is not the logo of this store. */}
          <span className="h-5 border-l border-hairline" />
          <p className="text-lead font-extrabold tracking-tight">
            Loom &amp; Lane <span className="text-small font-normal tracking-normal text-caption">demo store</span>
          </p>
        </div>
        <nav aria-label="Store" className="flex gap-x-5 max-[359px]:gap-x-3">
          {PAGES.map(({ href, name }) => (
            <Link
              key={href}
              href={href}
              aria-current={href === here ? "page" : undefined}
              className="inline-flex min-h-11 min-w-11 items-center font-medium no-underline decoration-2 underline-offset-8 aria-[current]:underline"
            >
              {name}
            </Link>
          ))}
        </nav>
        <MotionToggle className="ml-auto max-md:hidden" />
      </div>
    </header>
  );
}
