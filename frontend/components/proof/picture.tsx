import type { CSSProperties } from "react";
import type { Schema } from "@/lib/api/client";
import { cn } from "@/lib/utils";

type ImageRef = Schema<"ImageRef">;
type PictureProps = {
  image: Pick<ImageRef, "url" | "alt"> & Partial<Pick<ImageRef, "width" | "height">>;
  /** What it was made in front of goes on beside it. Nobody knows that of a photo from a shopper. */
  kind?: Schema<"Picture">["kind"];
  /** For what is far down a long page. */
  loading?: "lazy";
  onError?: () => void;
};

const GROUND = { garment: "bg-cloth", on_model: "studio", on_sample: "studio sample" } as const;

/** Fills the frame it stands in without ever cutting anything off a garment. */
export function Picture({ image: { url, alt, width = 3, height = 4 }, kind, loading, onError }: PictureProps) {
  const isInStudio = kind === "on_model" || kind === "on_sample";
  const picture = (
    <img
      src={url}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      className={cn(
        "absolute",
        // Always as high as the frame: at the sides there is nothing but the wall.
        isInStudio ? "inset-y-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2" : "inset-0 size-full object-contain",
      )}
      {...(onError && { onError })}
    />
  );
  if (!kind || kind === "on_you") return picture;
  const kept = { "--kept": (0.75 * height) / width } as CSSProperties;
  return (
    <span className={cn(GROUND[kind], "absolute inset-0 overflow-hidden")} style={isInStudio ? kept : undefined}>
      {picture}
    </span>
  );
}
