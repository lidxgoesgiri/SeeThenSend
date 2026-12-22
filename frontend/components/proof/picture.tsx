import type { Schema } from "@/lib/api/client";

type ImageRef = Schema<"ImageRef">;
type PictureProps = {
  image: Pick<ImageRef, "url" | "alt"> & Partial<Pick<ImageRef, "width" | "height">>;
  /** The studio behind the model has no end: where a frame is wider than the picture, its sides melt into the ground. */
  isOnModel?: boolean;
  /** For what is far down a long page. */
  loading?: "lazy";
  onError?: () => void;
};

/** Fills the frame it stands in without ever cutting anything off. */
export function Picture({ image: { url, alt, width, height }, isOnModel, loading, onError }: PictureProps) {
  const picture = (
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
  return isOnModel ? <span className="studio absolute inset-0">{picture}</span> : picture;
}
