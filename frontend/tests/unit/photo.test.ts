import { describe, expect, test } from "vitest";
import { fit } from "@/lib/photo";

describe("fit", () => {
  test("brings the long side of a 12 MP photo to 1600 px, in either direction", () => {
    expect(fit(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fit(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  });

  test("never enlarges a photo", () => {
    expect(fit(900, 1200)).toEqual({ width: 900, height: 1200 });
  });

  test("refuses a photo whose short side is below 400 px", () => {
    expect(fit(399, 800)).toBeNull();
    expect(fit(400, 800)).toEqual({ width: 400, height: 800 });
  });

  test("refuses a panorama that would end up below 400 px once it is reduced", () => {
    expect(fit(6000, 1400)).toBeNull();
  });
});
