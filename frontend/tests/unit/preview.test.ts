import { describe, expect, test } from "vitest";
import type { Schema } from "@/lib/api/client";
import { shopperState } from "@/lib/api/fixtures/orders";
import { otherColourLine, pictureOf, previewLine, type Arrival, type PreviewLine, type Showing } from "@/lib/preview";
import { optionOf } from "@/lib/shopper";

const look = (state: string, colour = "plum") => {
  const order = shopperState(state);
  const option = order && optionOf(order, `pullover-${colour}`);
  if (!option) throw new Error(`there is no state ${state}`);
  return { order, option };
};
const ready = (variantId: string): Arrival => ({ variantId, isReady: true, isWrapped: true });
type Ended = Pick<Schema<"TryOn">, "elapsed_ms" | "verdict" | "error">;
const made = (verdict: Ended["verdict"]): Ended => ({ elapsed_ms: 21_700, verdict, error: null });
const failure = (action: "retry" | "new_photo" | "none"): Ended => ({
  elapsed_ms: 21_700,
  verdict: null,
  error: { code: "engine-failed", message: "From the server.", action },
});

const nothing: PreviewLine = { button: null, news: "", isOnlySpoken: false, details: "", link: null };
const line = (
  { order, option }: ReturnType<typeof look>,
  more: { showing?: Showing; ended?: Ended; arrivals?: Arrival[] } = {},
) => previewLine({ order, option, showing: "best", ended: null, arrivals: [], ...more });

describe("the line under the picture", () => {
  test("before there is a photo it offers one thing", () => {
    expect(line(look("waiting"))).toEqual({ ...nothing, button: { does: "add-photo", text: "See it on me" } });
  });

  test("another colour is only tried when asked for, by its name", () => {
    expect(line(look("tried", "sage")).button).toEqual({ does: "start", text: "See Sage on me" });
  });

  test("while it is being made there is nothing to press here", () => {
    expect(line(look("making"))).toEqual({
      ...nothing,
      news: "Making your preview.",
      details: "You can answer now, or wait for it.",
    });
  });

  test("a finished preview is only said aloud, and only when it just arrived", () => {
    const button = { does: "change-photo", text: "Use another photo" };
    expect(line(look("tried"))).toEqual({ ...nothing, button });
    expect(line(look("tried"), { arrivals: [ready("pullover-plum")] })).toEqual({
      ...nothing,
      button,
      news: "Your preview is ready.",
      isOnlySpoken: true,
    });
  });

  test("a finished preview says how long it took, and that its colour was checked", () => {
    const details = (verdict: Ended["verdict"]) => line(look("tried"), { ended: made(verdict) }).details;
    expect(details("match")).toBe("Made in 22 s. The colour matches the garment photo.");
    // Its caption already says that nobody could check it.
    expect(details("unmeasured")).toBe("Made in 22 s.");
  });

  test.each([
    ["shifted", "Your preview came out in the wrong colour, so we're not using it."],
    ["shortened", "Your preview came out with sleeves that are too short, so we're not using it."],
  ])("a preview that came out %s is explained and can be shown and hidden again", (state, news) => {
    const wrong = line(look(state), { arrivals: [ready("pullover-plum")] });
    expect(wrong.news).toBe(news);
    expect(wrong.isOnlySpoken).toBe(false);
    expect(wrong.button).toEqual({ does: "change-photo", text: "Use another photo" });
    expect(wrong.link).toEqual({ to: "anyway", text: "Show it anyway" });
    expect(line(look(state), { showing: "anyway" }).link).toEqual({ to: "best", text: "Hide it" });
  });

  test.each([
    ["retry", "The preview didn't finish.", { does: "start", text: "Try again" }],
    ["new_photo", "That photo didn't work.", { does: "change-photo", text: "Choose another photo" }],
    ["none", "We can't make this preview.", null],
  ] as const)("a failure that asks for %s says what to do", (action, news, button) => {
    expect(line(look("retry"), { ended: failure(action) })).toEqual({
      ...nothing,
      button,
      news,
      details: "From the server.",
    });
  });

  test("a failure says nothing until its reason is known", () => {
    expect(line(look("retry"))).toEqual(nothing);
  });

  test("a failure that nobody can repair any more says why instead of asking to try again", () => {
    const { order, option } = look("retry");
    const usedUp = { available: false, reason: "order_cap", needs_code: false, remaining: 0 } as const;
    expect(line({ order: { ...order, live_tryon: usedUp }, option }, { ended: failure("retry") })).toEqual({
      ...nothing,
      news: "The preview didn't finish.",
      details: "You've used the live previews for this order. You can still see it on a model and answer.",
    });
  });

  test("without live previews there is still somebody to look at", () => {
    expect(line(look("off"))).toEqual({
      ...nothing,
      news: "Live previews are switched off right now.",
      details: "You can still see it on a model and answer.",
      link: { to: "sample", text: "See it on an example shopper" },
    });
    expect(line(look("off"), { showing: "sample" }).link).toEqual({ to: "best", text: "Back to the model" });
  });

  test("a settled order offers nothing", () => {
    expect(line(look("sent-with-photo"))).toEqual(nothing);
  });
});

describe("a preview that ends while another colour is on screen", () => {
  const plum: Arrival = { variantId: "pullover-plum", isReady: true, isWrapped: true };

  test("is announced by its colour, whatever became of it", () => {
    const { order, option } = look("tried", "sage");
    expect(otherColourLine(order, option, [plum])).toEqual({
      variantId: "pullover-plum",
      text: "Your preview in Plum is ready.",
      button: "See it",
    });
    expect(otherColourLine(order, option, [{ ...plum, isReady: false }])).toEqual({
      variantId: "pullover-plum",
      text: "Your preview in Plum didn't work out.",
      button: "See why",
    });
  });

  test("is no news on its own page", () => {
    const { order, option } = look("tried");
    expect(otherColourLine(order, option, [plum])).toBeNull();
    expect(otherColourLine(order, option, [])).toBeNull();
  });
});

describe("the picture", () => {
  const own = look("tried").option;
  const model = look("waiting").option;

  test("is the example shopper only where the shopper has none of their own", () => {
    expect(pictureOf(model, "sample", null)).toBe(model.sample);
    expect(pictureOf(own, "sample", null)).toBe(own.picture);
    expect(pictureOf({ ...model, sample: null }, "sample", null)).toBe(model.picture);
  });

  test.each([
    ["shifted", "color_shifted"],
    ["shortened", "sleeves_shortened"],
  ])("is the one that came out %s only when asked for, and it stays marked", (state, note) => {
    const { option } = look(state);
    const image = own.picture.image;
    expect(pictureOf(option, "best", image)).toBe(option.picture);
    expect(pictureOf(option, "anyway", null)).toBe(option.picture);
    expect(pictureOf(option, "anyway", image)).toEqual({ kind: "on_you", image, note, recorded_at: null });
    expect(pictureOf(model, "anyway", image)).toBe(model.picture);
  });
});
