import type { Schema } from "../api/client";
import { fullDate, type Zone } from "../format";

type TryOnError = NonNullable<Schema<"TryOn">["error"]>;
type LiveReason = NonNullable<Schema<"LiveReason">>;

export const AI_CAPTION = "AI-generated try-on. The real fit may differ.";

const WHO = { on_you: null, on_model: "On a model", on_sample: "On an example shopper" } as const;

const COLOUR_NOTE = {
  color_shifted: "The colour in this picture is wrong.",
  color_unchecked: "We couldn't check the colour in this picture.",
} satisfies Record<NonNullable<Schema<"Picture">["note"]>, string>;

/** Stands next to the model's picture, which takes the place of the one in the wrong colour. */
export const COLOUR_ALARM = "Your preview came out in the wrong colour, so we're not using it.";

/** The caption every picture of a garment stands on. */
export function pictureCaption({ kind, image, note, recorded_at }: Schema<"Picture">, zone: Zone = {}): string {
  if (kind === "garment") return image.ai_generated ? "AI-generated picture of the garment." : "Garment photo.";
  if (kind === "on_you" && note) return `${AI_CAPTION} ${COLOUR_NOTE[note]}`;
  const who = WHO[kind];
  return who && recorded_at ? `${AI_CAPTION} ${who}, recorded ${fullDate(recorded_at, zone)}.` : AI_CAPTION;
}

type Seen = { kind: Schema<"Picture">["kind"]; image: Pick<Schema<"ImageRef">, "ai_generated"> };

/** The caption where there is only room for what it is. */
export function shortCaption({ kind, image }: Seen): string {
  if (kind !== "garment") return "AI-generated try-on.";
  return image.ai_generated ? "AI-generated picture." : "Garment photo.";
}

/** Why nobody can start a preview. */
export const LIVE_REASON = {
  off: "Live previews are switched off right now.",
  order_cap: "You've used the live previews for this order.",
  workspace_cap: "This demo store has used its live previews for today.",
  daily_cap: "Today's live previews are used up. More tomorrow.",
  no_credits: "Live previews are used up for now.",
  engine_down: "The try-on service isn't answering.",
} satisfies Record<LiveReason, string>;

export const STILL_WORKS = "You can still see it on a model and answer.";

export const liveReasonText = (reason: LiveReason) => `${LIVE_REASON[reason]} ${STILL_WORKS}`;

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
