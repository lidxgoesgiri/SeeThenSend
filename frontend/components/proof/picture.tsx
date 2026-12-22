import type { Schema } from "@/lib/api/client";

type PictureProps = { image: Schema<"ImageRef">; onError?: () => void };

/** Fills the frame it stands in without ever cutting anything off. */
export function Picture({ image: { url, alt, width, height }, onError }: PictureProps) {
  return (
    <img
      src={url}
      alt={alt}
      width={width}
      height={height}
      className="absolute inset-0 size-full object-contain"
      {...(onError && { onError })}
    />
  );
}
