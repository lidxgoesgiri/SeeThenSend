import type { Schema } from "../api/client";
import { recordedOn, type Zone } from "../format";

type TryOnError = NonNullable<Schema<"TryOn">["error"]>;
type LiveReason = NonNullable<Schema<"LiveReason">>;

export const AI_CAPTION = "AI-generated try-on. The real fit may differ.";

const WHO = { on_you: null, on_model: "On a model", on_sample: "On an example shopper" } as const;

/** The caption every picture of a garment stands on. */
export function pictureCaption({ kind, image, recorded_at }: Schema<"Picture">, zone: Zone = {}): string {
  if (kind === "garment") return image.ai_generated ? "AI-generated picture of the garment." : "Garment photo.";
  const who = WHO[kind];
  return who && recorded_at ? `${AI_CAPTION} ${who}, recorded ${recordedOn(recorded_at, zone)}.` : AI_CAPTION;
}

export const COLOUR_NOTE = {
  color_shifted: "Your preview came out in the wrong colour, so we're not using it.",
  color_unchecked: "We couldn't check the colour in this picture.",
} satisfies Record<NonNullable<Schema<"Picture">["note"]>, string>;

const LIVE_REASON = {
  off: "Live previews are switched off right now.",
  order_cap: "You've used the live previews for this order.",
  workspace_cap: "This demo store has used its live previews for today.",
  daily_cap: "Today's live previews are used up. More tomorrow.",
  no_credits: "Live previews are used up for now.",
  engine_down: "The try-on service isn't answering.",
} satisfies Record<LiveReason, string>;

export const liveReasonText = (reason: LiveReason) =>
  `${LIVE_REASON[reason]} You can still see it on a model and answer.`;

const FAILURE_TITLE = {
  retry: "The preview didn't finish.",
  new_photo: "That photo didn't work.",
  none: "We can't make this preview.",
} satisfies Record<TryOnError["action"], string>;

export const failureTitle = (action: TryOnError["action"]) => FAILURE_TITLE[action];

/** How the measurements name each way a try-on can end badly. */
export const FAILURE_NAME = {
  "photo-rejected": "Photo not accepted",
  "garment-unsupported": "Garment not supported",
  "engine-error": "Request refused",
  "no-credits": "No credits left",
  "engine-failed": "Render failed",
  "start-timeout": "Never started",
  "render-timeout": "Took longer than 10 minutes",
  "result-lost": "Finished, but the picture could not be fetched",
} satisfies Record<TryOnError["code"], string>;
