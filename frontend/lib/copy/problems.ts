import type { ApiError, Schema } from "../api/client";
import { duration } from "../format";
import { liveReasonText } from "./tryon";

type Slug = Schema<"Problem">["type"];
type Reader = { side: "store" | "shopper"; doing: "reading" | "sending" };

/** What went wrong and what to do next, in words for the person looking at the screen. */
export function problemText({ type, problem }: Pick<ApiError, "type" | "problem">, { side, doing }: Reader): string {
  const unreadable = "We can't read that photo. Use a JPEG, PNG or WebP.";
  const text = {
    offline: "We can't reach the service. Check your connection and try again.",
    "/problems/invalid-request": "Check the marked fields.",
    "/problems/unsupported-image": unreadable,
    "/problems/unsupported-media": unreadable,
    "/problems/payload-too-large": "That photo is too large. Choose one under 4 MB.",
    "/problems/photo-too-small": "That photo is too small. We need at least 400 pixels on the shorter side.",
    "/problems/consent-required": "Tick the box to go on.",
    "/problems/access-code-invalid": "That code isn't right. It's in the testing instructions.",
    "/problems/photo-missing": "Add your photo first.",
    "/problems/live-tryon-unavailable": liveReasonText(problem?.reason ?? "off"),
    "/problems/unauthorized": "This demo store has expired.",
    "/problems/not-found":
      side === "shopper" ? "This link doesn't work. Ask the store to send it again." : "We can't find that order.",
    "/problems/order-already-resolved": "This order is already settled.",
    "/problems/variant-unavailable": "That colour is no longer available.",
    "/problems/client-ref-reused": "That order wasn't placed. Try again.",
    "/problems/order-limit": "This demo store is full. It holds 50 orders.",
    "/problems/experiment-not-ready": "The study isn't open yet.",
    "/problems/rate-limited": `Too many tries. Wait ${duration(problem?.retry_after ?? 60)}.`,
    "/problems/direct-access": "We can't reach the service from here.",
    "/problems/database-unavailable": "The service is waking up. We'll try again.",
    "/problems/internal":
      doing === "reading"
        ? "Something broke on our side. Try again."
        : "We're not sure that went through. Reload to check.",
  } satisfies Record<Slug | "offline", string>;
  // The backend may be newer than this page.
  return text[type] ?? problem?.detail;
}
