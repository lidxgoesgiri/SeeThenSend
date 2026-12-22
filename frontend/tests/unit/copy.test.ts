import { describe, expect, test } from "vitest";
import { ApiError, type Schema } from "@/lib/api/client";
import { eventText } from "@/lib/copy/events";
import { packing, shopperStatus, storeStatus, whatToDo } from "@/lib/copy/orders";
import { problemText } from "@/lib/copy/problems";
import { waitText, waitsWith } from "@/lib/copy/rules";
import { summaryText } from "@/lib/copy/summary";
import { failureTitle, liveReasonText, pictureCaption, shortCaption } from "@/lib/copy/tryon";

const now = new Date("2026-12-22T06:00:00Z");
const india = { timeZone: "Asia/Kolkata" };

type Held = Pick<Schema<"OrderFields">, "status" | "attention" | "resolution" | "message_sent_at" | "customer">;
const order = (change: Partial<Held>): Held => ({
  status: "on_hold",
  attention: "none",
  resolution: null,
  message_sent_at: "2026-12-22T05:00:00Z",
  customer: { name: "Meera Iyer", city: "Chennai", address_line: "14 Lake Road" },
  ...change,
});

describe("what the store reads", () => {
  test.each<[Partial<Held>, string, string]>([
    [{ message_sent_at: null }, "turn", "Message not sent"],
    [{ message_sent_at: null, attention: "no_answer" }, "turn", "Message not sent"],
    [{ attention: "address" }, "turn", "Address to check"],
    [{ attention: "no_answer" }, "turn", "No answer yet"],
    [{}, "waiting", "Waiting for Meera"],
    [{ status: "released", resolution: "shopper_send" }, "sent", "Meera said send"],
    [{ status: "released", resolution: "store_release" }, "sent", "Released by you"],
    [{ status: "released", resolution: "rule_release" }, "sent", "Released by your rule"],
    [{ status: "released", resolution: "not_held" }, "sent", "Not held"],
    [{ status: "cancelled", resolution: "shopper_cancel" }, "stopped", "Meera cancelled"],
    [{ status: "cancelled", resolution: "store_cancel" }, "stopped", "Cancelled by you"],
    [{ status: "cancelled", resolution: "rule_cancel" }, "stopped", "Cancelled by your rule"],
  ])("%o is %s: %s", (change, look, text) => {
    expect(storeStatus(order(change))).toEqual({ look, text });
  });
});

test("an order that needs the store says what can be done about it", () => {
  expect(whatToDo(order({ attention: "address" }))).toBe(
    "Meera says the address is wrong. Check it with them, then release or cancel.",
  );
  expect(whatToDo(order({ attention: "no_answer" }))).toBe(
    "No answer by the deadline. Send the message again, release, or cancel.",
  );
  expect(whatToDo(order({ attention: "no_answer", message_sent_at: null }))).toBeNull();
  expect(whatToDo(order({}))).toBeNull();
});

test("a settled order says what to pack", () => {
  const current_variant = { id: "pullover-sage", color_name: "Sage" };
  expect(packing({ status: "released", current_variant })).toEqual([
    "Pack the Sage one.",
    "No courier is connected in this demo.",
  ]);
  expect(packing({ status: "cancelled", current_variant })).toEqual(["Nothing to pack.", "The parcel stays with you."]);
});

describe("what the shopper reads", () => {
  type Seen = Pick<Schema<"ShopperOrder">, "attention" | "resolution" | "hold_until">;
  const seen = (change: Partial<Seen>): Seen => ({
    attention: "none",
    resolution: null,
    hold_until: "2026-12-23T04:10:00Z",
    ...change,
  });
  test.each<[Partial<Seen>, string, string]>([
    [{}, "turn", "Held for you until tomorrow, 09:40"],
    [{ attention: "address" }, "turn", "We told the store your address is wrong. You can still answer."],
    [{ attention: "no_answer" }, "turn", "Still held for you. The store is waiting for your answer."],
    [{ resolution: "shopper_send" }, "sent", "Your answer: send it in Sage"],
    [{ resolution: "shopper_cancel" }, "stopped", "Your answer: cancel"],
    [{ resolution: "rule_cancel" }, "stopped", "No answer came in time, so the store cancelled it."],
    [{ resolution: "not_held" }, "sent", "This order went straight out."],
  ])("%o is %s: %s", (change, look, text) => {
    expect(shopperStatus(seen(change), "Sage", now, india)).toEqual({ look, text });
  });
});

describe("problems", () => {
  const error = (type: string, more: Partial<Schema<"Problem">> = {}) =>
    new ApiError({ type: `/problems/${type}` as Schema<"Problem">["type"], title: "t", status: 400, detail: "From the server.", ...more });

  test("the words depend on who reads and on what was being done", () => {
    expect(problemText(error("not-found"), { side: "shopper", doing: "reading" })).toBe(
      "This link doesn't work. Ask the store to send it again.",
    );
    expect(problemText(error("not-found"), { side: "store", doing: "reading" })).toBe("We can't find that order.");
    expect(problemText(error("internal"), { side: "store", doing: "reading" })).toBe("Something broke on our side. Try again.");
    expect(problemText(error("internal"), { side: "store", doing: "sending" })).toBe(
      "We're not sure that went through. Reload to check.",
    );
  });

  test("waiting times and reasons come from the answer", () => {
    expect(problemText(error("rate-limited", { retry_after: 90 }), { side: "store", doing: "sending" })).toBe(
      "Too many tries. Wait 2 minutes.",
    );
    expect(
      problemText(error("live-tryon-unavailable", { reason: "workspace_cap" }), { side: "shopper", doing: "sending" }),
    ).toBe("This demo store has used its live previews for today. You can still see it on a model and answer.");
  });

  test("a type we do not know shows what the server wrote", () => {
    expect(problemText(error("brand-new"), { side: "store", doing: "reading" })).toBe("From the server.");
  });

  test("no connection has its own words", () => {
    expect(problemText(new ApiError("offline"), { side: "shopper", doing: "reading" })).toBe(
      "We can't reach the service. Check your connection and try again.",
    );
  });
});

describe("the log", () => {
  const event = (change: Partial<Schema<"OrderEvent">>): Schema<"OrderEvent"> => ({
    type: "created",
    actor: "system",
    at: "2026-12-22T04:10:00Z",
    from_color: null,
    to_color: null,
    ...change,
  });
  const about = { firstName: "Meera", holdUntil: "2026-12-23T04:10:00Z", now, zone: india };
  test.each<[Partial<Schema<"OrderEvent">>, string]>([
    [{ type: "created" }, "Order came in"],
    [{ type: "held" }, "Held until tomorrow, 09:40"],
    [{ type: "message_sent", actor: "store" }, "You prepared the message"],
    [{ type: "opened", actor: "shopper" }, "Meera opened it"],
    [{ type: "swapped", actor: "shopper", from_color: "Cobalt", to_color: "Mustard" }, "Changed from Cobalt to Mustard"],
    [{ type: "released", actor: "shopper" }, "Released by Meera"],
    [{ type: "released", actor: "rule" }, "Released by your rule"],
    [{ type: "released", actor: "system" }, "Released without asking"],
    [{ type: "cancelled", actor: "store" }, "Cancelled by you"],
  ])("%o reads %s", (change, text) => {
    expect(eventText(event(change), about)).toBe(text);
  });

  test("an order that was never held says so in the same words as its label", () => {
    expect(eventText(event({ type: "released", actor: "rule" }), { ...about, wasHeld: false })).toBe("Not held");
  });
});

describe("pictures", () => {
  const picture = (change: Partial<Schema<"Picture">>, ai = true): Schema<"Picture"> => ({
    kind: "on_model",
    image: { url: "/x.jpg", width: 900, height: 1200, alt: "AI-generated try-on: tee in Rust", ai_generated: ai },
    note: null,
    recorded_at: "2026-12-21T06:00:00Z",
    ...change,
  });
  test.each<[string, Partial<Schema<"Picture">>, boolean, string]>([
    ["a try-on on the shopper", { kind: "on_you", recorded_at: null }, true, "AI-generated try-on. The real fit may differ."],
    [
      "a try-on whose colour nobody could measure",
      { kind: "on_you", recorded_at: null, note: "color_unchecked" },
      true,
      "AI-generated try-on. The real fit may differ. We couldn't check the colour in this picture.",
    ],
    [
      "a try-on in the wrong colour",
      { kind: "on_you", recorded_at: null, note: "color_shifted" },
      true,
      "AI-generated try-on. The real fit may differ. The colour in this picture is wrong.",
    ],
    [
      "a try-on whose sleeves came out short",
      { kind: "on_you", recorded_at: null, note: "sleeves_shortened" },
      true,
      "AI-generated try-on. The real fit may differ. The sleeves in this picture are too short.",
    ],
    [
      "a model, shown because the shopper's own came out wrong",
      { note: "color_shifted" },
      true,
      "AI-generated try-on. The real fit may differ. On a model, recorded 21 Dec 2026.",
    ],
    [
      "a recorded try-on on a model",
      {},
      true,
      "AI-generated try-on. The real fit may differ. On a model, recorded 21 Dec 2026.",
    ],
    [
      "a recorded try-on on the example shopper",
      { kind: "on_sample" },
      true,
      "AI-generated try-on. The real fit may differ. On an example shopper, recorded 21 Dec 2026.",
    ],
    ["a real garment photo", { kind: "garment", recorded_at: null }, false, "Garment photo."],
    ["a generated garment picture", { kind: "garment", recorded_at: null }, true, "AI-generated picture of the garment."],
  ])("%s", (_, change, ai, text) => {
    expect(pictureCaption(picture(change, ai), india)).toBe(text);
  });
});

test("a failed preview is named after what can be done about it", () => {
  expect(failureTitle("retry")).toBe("The preview didn't finish.");
  expect(failureTitle("new_photo")).toBe("That photo didn't work.");
  expect(failureTitle("none")).toBe("We can't make this preview.");
});

test("every reason ends with what still works", () => {
  expect(liveReasonText("off")).toBe(
    "Live previews are switched off right now. You can still see it on a model and answer.",
  );
});

describe("what the messages changed", () => {
  const ANSWERED = "2 of 5 messages answered, usually after 18 minutes.";
  const SAVED = "1 parcel not sent, about ₹160 saved if a refused parcel costs ₹160.";
  const nothingSaved = { dispatches_avoided: 0, avoided_cost_inr: 0 };

  test.each<[Partial<Parameters<typeof summaryText>[0]>, string]>([
    [{}, `${ANSWERED} ${SAVED}`],
    [
      { dispatches_avoided: 8, avoided_cost_inr: 1280 },
      `${ANSWERED} 8 parcels not sent, about ₹1,280 saved if a refused parcel costs ₹160.`,
    ],
    [{ rto_cost_inr: 0, avoided_cost_inr: 0 }, `${ANSWERED} 1 parcel not sent.`],
    [nothingSaved, ANSWERED],
    [{ ...nothingSaved, answered: 0, median_minutes_to_answer: null }, "0 of 5 messages answered."],
    [{ ...nothingSaved, messages_sent: 1, answered: 1 }, "1 of 1 message answered, usually after 18 minutes."],
    [{ messages_sent: 0, answered: 0, median_minutes_to_answer: null }, SAVED],
    [{ ...nothingSaved, messages_sent: 0, answered: 0, median_minutes_to_answer: null }, ""],
  ])("%o reads: %s", (change, text) => {
    const saved = { dispatches_avoided: 1, avoided_cost_inr: 160, rto_cost_inr: 160 };
    const summary = { messages_sent: 5, answered: 2, median_minutes_to_answer: 18, ...saved };
    expect(summaryText({ ...summary, ...change })).toBe(text);
  });

  test.each([
    [0.4, "within a minute"],
    [1.2, "after 1 minute"],
    [90, "after 90 minutes"],
    [125, "after 2 hours"],
    [4320, "after 72 hours"],
  ])("a median of %d minutes is usually %s", (median_minutes_to_answer, text) => {
    expect(summaryText({ messages_sent: 3, answered: 2, median_minutes_to_answer, ...nothingSaved, rto_cost_inr: 160 })).toBe(
      `2 of 3 messages answered, usually ${text}.`,
    );
  });
});

describe("how long an order waits", () => {
  test.each([
    [5, "5 minutes"],
    [60, "1 hour"],
    [90, "90 minutes"],
    [1440, "24 hours"],
    [1500, "25 hours"],
    [2880, "2 days"],
    [10_080, "7 days"],
  ])("%d minutes is %s", (minutes, text) => {
    expect(waitText(minutes)).toBe(text);
  });

  test("the choices go from five minutes to seven days and keep the one the store has", () => {
    const usual = waitsWith(1440);
    expect([usual[0], usual.at(-1)]).toEqual([5, 10_080]);
    expect(waitsWith(100)).toEqual([...usual, 100].toSorted((a, b) => a - b));
  });
});

test("next to a small picture stands only what it is", () => {
  const image = { ai_generated: true };
  expect(shortCaption({ kind: "garment", image: { ai_generated: false } })).toBe("Garment photo.");
  expect(shortCaption({ kind: "garment", image })).toBe("AI-generated picture.");
  expect(shortCaption({ kind: "on_model", image })).toBe("AI-generated try-on.");
});
