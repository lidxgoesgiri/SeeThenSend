import type { Schema } from "./api/client";

type Order = Schema<"Order">;

/** What needs the store comes first. */
const GROUPS = ["your-turn", "waiting", "done"] as const;

export type Group = (typeof GROUPS)[number];
export type Tab = "all" | Group;

export function groupOf({
  status,
  attention,
  message_sent_at,
}: Pick<Order, "status" | "attention" | "message_sent_at">): Group {
  if (status !== "on_hold") return "done";
  return message_sent_at && attention === "none" ? "waiting" : "your-turn";
}

type Sortable = Pick<Order, "number" | "status" | "attention" | "message_sent_at">;

const rank = (order: Sortable) => GROUPS.indexOf(groupOf(order));

/** What needs the store first, and the newest order first in every group. */
export const inOrder = <Row extends Sortable>(orders: readonly Row[]): Row[] =>
  orders.toSorted((a, b) => rank(a) - rank(b) || b.number - a.number);

export function firstToOpen<Row extends Sortable>(orders: readonly Row[]): Row | undefined {
  const sorted = inOrder(orders);
  return sorted.find(({ status, message_sent_at }) => status === "on_hold" && !message_sent_at) ?? sorted[0];
}

type Changing = "status" | "attention" | "resolution" | "message_sent_at" | "current_variant";

/** Everything that can still change about an order, in one value that can be compared. */
export const stateOf = (order: Pick<Order, Changing>) =>
  [order.status, order.attention, order.resolution, order.message_sent_at, order.current_variant.id].join(" ");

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

/** The address of the board: which orders are listed, and which one is open. */
export const boardAddress = (orderId: string | null, tab: Tab) =>
  `/store${orderId ? `/orders/${orderId}` : ""}${tab === "all" ? "" : `?tab=${tab}`}`;

export const orderIn = (path: string) => /^\/store\/orders\/([^/]+)$/.exec(path)?.[1] ?? null;
export const tabIn = (tab: string | null): Tab => GROUPS.find((group) => group === tab) ?? "all";
