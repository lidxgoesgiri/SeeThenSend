import { expect, test } from "vitest";
import { isSamePicture } from "@/lib/picture";

const image = (url: string) => ({ url, width: 900, height: 1200, alt: "", ai_generated: true });

test("the end of a private address changes on every read, the picture does not", () => {
  const first = image("/api/v1/images/7d2f?exp=1766383200&sig=aa");
  expect(isSamePicture(first, image("/api/v1/images/7d2f?exp=1766383800&sig=bb"))).toBe(true);
  expect(isSamePicture(first, image("/api/v1/images/91c0?exp=1766383200&sig=aa"))).toBe(false);
});
