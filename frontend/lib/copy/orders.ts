import type { Schema } from "../api/client";
import { moment, type Zone } from "../format";

/**
 * How a status looks: `turn` waits for the reader, `waiting` waits for somebody else, `sent` and `stopped` are final.
 */
export type Look = "turn" | "waiting" | "sent" | "stopped";
export type Status = { look: Look; text: string };

type Resolution = NonNullable<Schema<"Resolution">>;
type StoreView = Pick<Schema<"OrderFields">, "attention" | "resolution" | "message_sent_at" | "customer">;
type ShopperView = Pick<Schema<"ShopperOrder">, "attention" | "resolution" | "hold_until">;

export const firstName = (name: string) => name.split(" ")[0] ?? name;

const FINAL_LOOK = {
  not_held: "sent",
  shopper_send: "sent",
  rule_release: "sent",
  store_release: "sent",
  shopper_cancel: "stopped",
  rule_cancel: "stopped",
  store_cancel: "stopped",
} satisfies Record<Resolution, Look>;

export function storeStatus({ attention, resolution, message_sent_at, customer }: StoreView): Status {
  const name = firstName(customer.name);
  if (resolution) {
    const text = {
      not_held: "Not held",
      shopper_send: `${name} said send`,
      rule_release: "Released by your rule",
      store_release: "Released by you",
      shopper_cancel: `${name} cancelled`,
      rule_cancel: "Cancelled by your rule",
      store_cancel: "Cancelled by you",
    } satisfies Record<Resolution, string>;
    return { look: FINAL_LOOK[resolution], text: text[resolution] };
  }
  if (!message_sent_at) return { look: "turn", text: "Send the message" };
  const text = { address: "Address to check", no_answer: "No answer yet", none: `Waiting for ${name}` };
  return { look: attention === "none" ? "waiting" : "turn", text: text[attention] };
}

/** `colour` is the one the order will be sent in. */
export function shopperStatus(
  { attention, resolution, hold_until }: ShopperView,
  colour: string,
  now: Date,
  zone: Zone = {},
): Status {
  if (resolution) {
    const text = {
      not_held: "This order went straight out.",
      shopper_send: `Your answer: send it in ${colour}`,
      rule_release: "No answer came in time, so the store sent this order.",
      store_release: "The store sent this order.",
      shopper_cancel: "Your answer: cancel",
      rule_cancel: "No answer came in time, so the store cancelled it.",
      store_cancel: "The store cancelled this order.",
    } satisfies Record<Resolution, string>;
    return { look: FINAL_LOOK[resolution], text: text[resolution] };
  }
  const text = {
    address: "We told the store your address is wrong. You can still answer.",
    no_answer: "Still held for you. The store is waiting for your answer.",
    none: hold_until ? `Held for you until ${moment(hold_until, now, zone)}` : "Held for you",
  };
  return { look: "turn", text: text[attention] };
}
