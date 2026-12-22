import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** One of a few, as a piece of paper to put a finger on. The real radio button covers all of it. */
export const Choice = ({ className, children, ...props }: ComponentProps<"input">) => (
  <label
    className={cn(
      "relative flex min-h-12 items-center gap-2.5 bg-paper px-2.5 py-2 text-small leading-tight font-semibold inset-ring inset-ring-control outline-offset-3 outline-ink has-checked:inset-ring-2 has-checked:inset-ring-ink has-focus-visible:outline-2",
      className,
    )}
  >
    <input type="radio" className="absolute inset-0 size-full scroll-mb-40 cursor-pointer opacity-0" {...props} />
    {children}
  </label>
);
