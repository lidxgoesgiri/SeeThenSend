import type { Schema } from "../api/client";
import { moment, type Zone } from "../format";

type OrderEvent = Schema<"OrderEvent">;
type About = {
  firstName: string;
  holdUntil: string | null;
  now: Date;
  zone?: Zone;
  /** False when the rule let the order pass, so nobody was ever asked. */
  wasHeld?: boolean;
};

/** One line of an order's log, as the store reads it. */
export function eventText({ type, actor, from_color, to_color }: OrderEvent, about: About): string {
  const { firstName: name, holdUntil, now, zone, wasHeld = true } = about;
  const by = {
    shopper: `by ${name}`,
    store: "by you",
    rule: "by your rule",
    system: "without asking",
  } satisfies Record<OrderEvent["actor"], string>;
  const text = {
    created: "Order came in",
    held: holdUntil ? `Held until ${moment(holdUntil, now, zone)}` : "Held",
    message_sent: "You prepared the message",
    opened: `${name} opened it`,
    photo_added: `${name} added a photo`,
    photo_deleted: "Photo deleted",
    tryon_ready: "Preview ready",
    tryon_failed: "Preview failed",
    address_flagged: `${name} said the address is wrong`,
    no_answer_flagged: "No answer in time",
    swapped: `Changed from ${from_color} to ${to_color}`,
    released: wasHeld ? `Released ${by[actor]}` : "Not held",
    cancelled: `Cancelled ${by[actor]}`,
  } satisfies Record<OrderEvent["type"], string>;
  return text[type];
}
