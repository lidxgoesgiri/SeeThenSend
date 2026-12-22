import type { Schema } from "@/lib/api/client";

type ImageRef = Schema<"ImageRef">;
type PictureProps = {
  image: Pick<ImageRef, "url" | "alt"> & Partial<Pick<ImageRef, "width" | "height">>;
  /** For what is far down a long page. */
  loading?: "lazy";
  onError?: () => void;
};

/** Fills the frame it stands in without ever cutting anything off. */
export function Picture({ image: { url, alt, width, height }, loading, onError }: PictureProps) {
  return (
    <img
      src={url}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      className="absolute inset-0 size-full object-contain"
      {...(onError && { onError })}
    />
  );
}
