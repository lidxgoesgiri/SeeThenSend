import type { Schema } from "./api/client";
import { failureTitle, LIVE_REASON, liveReasonText, setAsideText, STILL_WORKS } from "./copy/tryon";
import { optionOf, previewOf } from "./shopper";

type ShopperOrder = Schema<"ShopperOrder">;
type ShopperOption = Schema<"ShopperOption">;
type Picture = Schema<"Picture">;

/** Which picture stands in the frame: the best there is, the example shopper, or one we would not have shown. */
export type Showing = "best" | "sample" | "anyway";

/** A try-on that ended while the page was open. `isWrapped`: the parcel around its picture is still closed. */
export type Arrival = { variantId: string; isReady: boolean; isWrapped: boolean };

export type PreviewLine = {
  /** Next to the caption. */
  button: { does: "add-photo" | "change-photo" | "start"; text: string } | null;
  /** Read aloud whenever it changes. */
  news: string;
  /** The picture itself is the news on screen. What stands in `details` is seen all the same. */
  isOnlySpoken: boolean;
  /** What else there is to say, never read aloud by itself. */
  details: string;
  link: { to: Showing; text: string } | null;
};

const NOTHING: PreviewLine = { button: null, news: "", isOnlySpoken: false, details: "", link: null };

type PreviewState = {
  order: ShopperOrder;
  option: ShopperOption;
  showing: Showing;
  /** How the try-on of this colour went, once that is known. */
  ended: Pick<Schema<"TryOn">, "elapsed_ms" | "verdict" | "error"> | null;
  arrivals: Arrival[];
};

const isSampleShown = ({ sample, picture }: ShopperOption, showing: Showing) =>
  showing === "sample" && sample !== null && picture.kind !== "on_you";

export function pictureOf(option: ShopperOption, showing: Showing, setAside: Schema<"ImageRef"> | null): Picture {
  if (isSampleShown(option, showing) && option.sample) return option.sample;
  const { note } = option.picture;
  if (showing === "anyway" && setAside && setAsideText(note)) {
    return { kind: "on_you", image: setAside, note, recorded_at: null };
  }
  return option.picture;
}

/** The caption already says so when the colour could not be checked. */
const madeText = ({ elapsed_ms, verdict }: NonNullable<PreviewState["ended"]>) =>
  `Made in ${Math.round(elapsed_ms / 1000)} s.${verdict === "match" ? " The colour matches the garment photo." : ""}`;

function wayBack({ picture }: ShopperOption): PreviewLine["link"] {
  return { to: "best", text: picture.kind === "garment" ? "Back to the garment" : "Back to the model" };
}

/** What stands under the picture: how the preview of this colour is doing and what can be done about it. */
export function previewLine({ order, option, showing, ended, arrivals }: PreviewState): PreviewLine {
  const { available, reason } = order.live_tryon;
  const link = isSampleShown(option, showing) ? wayBack(option) : null;
  switch (previewOf(order, option)) {
    case "none":
      return NOTHING;
    case "add-photo":
      return { ...NOTHING, button: { does: "add-photo", text: "See it on me" }, link };
    case "try-colour":
      return { ...NOTHING, button: { does: "start", text: `See ${option.color_name} on me` }, link };
    case "making":
      return { ...NOTHING, news: "Making your preview.", details: "You can answer now, or wait for it." };
    case "change-photo": {
      const isNew = arrivals.some(({ variantId }) => variantId === option.variant_id);
      return {
        ...NOTHING,
        button: { does: "change-photo", text: "Use another photo" },
        news: isNew ? "Your preview is ready." : "",
        isOnlySpoken: isNew,
        details: ended ? madeText(ended) : "",
      };
    }
    case "set-aside":
      return {
        ...NOTHING,
        button: available ? { does: "change-photo", text: "Use another photo" } : null,
        news: setAsideText(option.picture.note) ?? "",
        link: showing === "anyway" ? { to: "best", text: "Hide it" } : { to: "anyway", text: "Show it anyway" },
      };
    case "failed": {
      const failure = ended?.error;
      if (!failure) return NOTHING;
      const repair = {
        retry: { does: "start", text: "Try again" },
        new_photo: { does: "change-photo", text: "Choose another photo" },
        none: null,
      } as const;
      const button = repair[failure.action];
      const isStuck = button !== null && !available && reason !== null;
      return {
        ...NOTHING,
        button: available ? button : null,
        news: failureTitle(failure.action),
        details: isStuck ? liveReasonText(reason) : failure.message,
        link,
      };
    }
    case "unavailable":
      return {
        ...NOTHING,
        ...(reason && { news: LIVE_REASON[reason], details: STILL_WORKS }),
        link: link ?? (option.sample ? { to: "sample", text: "See it on an example shopper" } : null),
      };
  }
}

/** News about a colour that is not on screen, with the way to it. */
export function otherColourLine(order: ShopperOrder, option: ShopperOption, arrivals: Arrival[]) {
  const arrival = arrivals.find(({ variantId }) => variantId !== option.variant_id);
  if (!arrival) return null;
  const { variantId, isReady } = arrival;
  const colour = optionOf(order, variantId)?.color_name;
  return isReady
    ? { variantId, text: `Your preview in ${colour} is ready.`, button: "See it" }
    : { variantId, text: `Your preview in ${colour} didn't work out.`, button: "See why" };
}
