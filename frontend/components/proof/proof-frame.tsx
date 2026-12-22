import type { Schema } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type ProofFrameProps = {
  image: Schema<"ImageRef">;
  /** Dashed while the garment still waits for an answer, solid once it has one, none where nobody is asked. */
  edge?: "waiting" | "settled" | "none";
  caption?: string;
  className?: string;
};

/** A picture of a garment the way a print shop shows a proof: whole, upright, on a quiet ground. */
export function ProofFrame({ image, edge = "none", caption, className }: ProofFrameProps) {
  return (
    <figure className="grid gap-2">
      <div className={cn("relative aspect-3/4 bg-photo", className)}>
        <img
          src={image.url}
          alt={image.alt}
          width={image.width}
          height={image.height}
          className="absolute inset-0 size-full object-contain"
        />
        {edge !== "none" && (
          <span
            className={cn(
              "pointer-events-none absolute inset-2.5 border-2",
              edge === "waiting" ? "border-dashed border-hold" : "border-ink",
            )}
          />
        )}
      </div>
      {caption && <figcaption className="text-small text-caption">{caption}</figcaption>}
    </figure>
  );
}
