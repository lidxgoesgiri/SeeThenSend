import { describe, expect, test } from "vitest";
import type { Schema } from "@/lib/api/client";
import { awaitsAnswer, groupOf, inOrder, phoneShows, shopperToken } from "@/lib/store";

type Order = Pick<Schema<"Order">, "number" | "status" | "attention" | "message_sent_at" | "opened_at">;

const sent = "2026-12-22T05:00:00Z";
const order = (change: Partial<Order> = {}): Order => ({
  number: 1006,
  status: "on_hold",
  attention: "none",
  message_sent_at: null,
  opened_at: null,
  ...change,
});

test("an order is the store's turn until the message is out, and again when something needs a look", () => {
  expect(groupOf(order())).toBe("your-turn");
  expect(groupOf(order({ message_sent_at: sent }))).toBe("waiting");
  expect(groupOf(order({ message_sent_at: sent, attention: "address" }))).toBe("your-turn");
  expect(groupOf(order({ message_sent_at: sent, attention: "no_answer" }))).toBe("your-turn");
  expect(groupOf(order({ status: "released" }))).toBe("done");
  expect(groupOf(order({ status: "cancelled", attention: "address" }))).toBe("done");
});

test("the list starts with what needs the store, newest first in each group", () => {
  const orders = [
    order({ number: 1001, status: "cancelled" }),
    order({ number: 1002, status: "released" }),
    order({ number: 1003, message_sent_at: sent, attention: "no_answer" }),
    order({ number: 1005, message_sent_at: sent }),
    order({ number: 1006 }),
  ];
  expect(inOrder(orders).map(({ number }) => number)).toEqual([1006, 1003, 1005, 1002, 1001]);
  expect(orders[0]?.number).toBe(1001);
});

test("only an order whose message is out can be answered at any moment", () => {
  expect(awaitsAnswer(order())).toBe(false);
  expect(awaitsAnswer(order({ message_sent_at: sent }))).toBe(true);
  expect(awaitsAnswer(order({ message_sent_at: sent, attention: "address" }))).toBe(true);
  expect(awaitsAnswer(order({ message_sent_at: sent, status: "released" }))).toBe(false);
});

describe("what is on the shopper's phone", () => {
  test("nothing before the message, the message before it is opened, then the page", () => {
    expect(phoneShows(order(), false)).toBe("nothing");
    expect(phoneShows(order({ message_sent_at: sent }), false)).toBe("message");
    expect(phoneShows(order({ message_sent_at: sent }), true)).toBe("page");
    expect(phoneShows(order({ message_sent_at: sent, opened_at: sent }), false)).toBe("page");
  });

  test("a settled order shows its page even when nobody ever opened it", () => {
    expect(phoneShows(order({ status: "released" }), false)).toBe("page");
    expect(phoneShows(order({ status: "cancelled", message_sent_at: sent }), false)).toBe("page");
  });
});

test("the token is what stands behind the #", () => {
  expect(shopperToken("https://seethensend.example/o#order.4f1c.x9")).toBe("order.4f1c.x9");
});
