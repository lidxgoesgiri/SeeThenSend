import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

/** Closer to the frame in a low one, where there is less room above a head and below the feet. */
const EDGE = "absolute inset-[min(10px,2.5cqh)] border-2 transition-opacity duration-200";

type ProofFrameProps = {
  ref?: Ref<HTMLDivElement>;
  /** Dashed while the garment still waits for an answer, solid once it has one, none where nobody is asked. */
  edge?: "waiting" | "settled" | "none";
  className?: string;
  children: ReactNode;
};

/** A picture of a garment the way a print shop shows a proof: whole, upright, on a quiet ground. */
export function ProofFrame({ ref, edge = "none", className, children }: ProofFrameProps) {
  return (
    <div ref={ref} data-slot="proof" className={cn("relative bg-photo", className)}>
      {children}
      {edge !== "none" && (
        <span className="pointer-events-none absolute inset-0 [container-type:size]">
          <span
            data-slot="edge"
            className={cn(EDGE, "border-dashed border-hold", edge === "settled" && "opacity-0")}
          />
          <span className={cn(EDGE, "border-ink", edge === "waiting" && "opacity-0")} />
        </span>
      )}
    </div>
  );
}
