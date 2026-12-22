import type { Look } from "@/lib/copy/orders";
import { cn } from "@/lib/utils";

const LOOK = {
  turn: "bg-hold px-2.5 py-2 text-ink",
  waiting: "border-2 border-dashed border-hold bg-paper px-2 py-1.5 text-ink",
  sent: "bg-ink px-2.5 py-2 text-paper",
  stopped: "border border-ink bg-paper px-2.25 py-1.75 text-ink",
} satisfies Record<Look, string>;

export const labelOf = (look: Look) =>
  cn("inline-flex items-center justify-center text-label", LOOK[look]);
