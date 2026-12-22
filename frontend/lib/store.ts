import type { Schema } from "./api/client";

type Order = Schema<"Order">;

export type Group = "your-turn" | "waiting" | "done";

const RANK = { "your-turn": 0, waiting: 1, done: 2 } satisfies Record<Group, number>;

export function groupOf({
  status,
  attention,
  message_sent_at,
}: Pick<Order, "status" | "attention" | "message_sent_at">): Group {
  if (status !== "on_hold") return "done";
  return message_sent_at && attention === "none" ? "waiting" : "your-turn";
}

/** What needs the store first, and the newest order first in every group. */
export const inOrder = <Row extends Pick<Order, "number" | "status" | "attention" | "message_sent_at">>(
  orders: readonly Row[],
): Row[] => orders.toSorted((a, b) => RANK[groupOf(a)] - RANK[groupOf(b)] || b.number - a.number);

/** Only such an order can change without the store doing anything. */
export const awaitsAnswer = ({ status, message_sent_at }: Pick<Order, "status" | "message_sent_at">) =>
  status === "on_hold" && message_sent_at !== null;

/** `linkOpened`: the link in the message was tapped on this very screen. */
export function phoneShows(
  { status, message_sent_at, opened_at }: Pick<Order, "status" | "message_sent_at" | "opened_at">,
  linkOpened: boolean,
): "nothing" | "message" | "page" {
  if (status !== "on_hold" || opened_at || linkOpened) return "page";
  return message_sent_at ? "message" : "nothing";
}

export const shopperToken = (shopperUrl: string) => new URL(shopperUrl).hash.slice(1);
