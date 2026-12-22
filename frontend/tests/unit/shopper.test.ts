import { describe, expect, test } from "vitest";
import type { Schema } from "@/lib/api/client";
import { shopperOrder } from "@/lib/api/fixtures/orders";
import type { Status } from "@/lib/copy/orders";
import { optionOf, previewOf, receipt, tape, type Preview } from "@/lib/shopper";

type Order = Schema<"ShopperOrder">;
type Option = Schema<"ShopperOption">;

const now = new Date("2026-12-22T06:00:00Z");
const india = { timeZone: "Asia/Kolkata" };

const plum = (change: Partial<Option> = {}): Option => {
  const option = optionOf(shopperOrder(), "pullover-plum");
  if (!option) throw new Error("the sample order has no plum");
  return { ...option, ...change };
};

describe("what the shopper can do about a preview", () => {
  const photo = { delete_after: "2026-12-29T06:00:00Z" };
  const usedUp = { available: false, reason: "order_cap", needs_code: false, remaining: 0 } as const;
  const settled = { status: "released", can_answer: false, live_tryon: { ...usedUp, reason: null } } as const;
  const tryon = (status: Schema<"TryOnStatus">) => ({ id: "2f0c1e0a-0000-4000-8000-000000000001", status });
  const onYou = { ...plum().picture, kind: "on_you", recorded_at: null } as const;
  const wrongColour = { ...plum().picture, note: "color_shifted" } as const;
  const shortSleeves = { ...plum().picture, note: "sleeves_shortened" } as const;

  test.each<[string, Partial<Order>, Partial<Option>, Preview]>([
    ["there is no photo yet", {}, {}, "add-photo"],
    ["there is a photo, never tried in this colour", { photo }, {}, "try-colour"],
    ["it waits for its turn", { photo }, { tryon: tryon("queued") }, "making"],
    ["it is being made", { photo }, { tryon: tryon("rendering") }, "making"],
    ["it is being made with the last credit", { photo, live_tryon: usedUp }, { tryon: tryon("rendering") }, "making"],
    ["they see themselves", { photo }, { tryon: tryon("ready"), picture: onYou }, "change-photo"],
    ["they see themselves, nothing left to try", { photo, live_tryon: usedUp }, { tryon: tryon("ready"), picture: onYou }, "none"],
    ["it came out in another colour", { photo }, { tryon: tryon("ready"), picture: wrongColour }, "set-aside"],
    ["it came out with short sleeves", { photo }, { tryon: tryon("ready"), picture: shortSleeves }, "set-aside"],
    ["it failed", { photo }, { tryon: tryon("failed") }, "failed"],
    ["it was deleted with the photo", {}, { tryon: tryon("deleted") }, "add-photo"],
    ["nothing is left and this colour was never tried", { live_tryon: usedUp }, {}, "unavailable"],
    ["the order is settled", settled, {}, "none"],
    ["the order was settled while it was being made", { ...settled, photo }, { tryon: tryon("rendering") }, "none"],
  ])("%s", (_, order, option, preview) => {
    expect(previewOf(shopperOrder(order), plum(option))).toBe(preview);
  });
});

describe("the receipt", () => {
  type Row = [NonNullable<Schema<"Resolution">>, Schema<"PaymentMethod">, string, Status | null, string];
  test.each<Row>([
    ["shopper_send", "cod", "Thanks, Meera.", { look: "sent", text: "Sent in Plum" }, "Loom & Lane has your answer. You pay ₹1,499 at the door."],
    ["shopper_send", "prepaid", "Thanks, Meera.", { look: "sent", text: "Sent in Plum" }, "Loom & Lane has your answer."],
    ["shopper_cancel", "cod", "Thanks, Meera.", { look: "stopped", text: "Cancelled" }, "Loom & Lane has your answer. There is nothing to pay."],
    ["store_release", "cod", "The store sent this order.", null, "You pay ₹1,499 at the door."],
    ["rule_release", "cod", "No answer came in time, so the store sent this order.", null, "You pay ₹1,499 at the door."],
    ["not_held", "prepaid", "This order went straight out.", null, ""],
    ["store_cancel", "cod", "The store cancelled this order.", null, "There is nothing to pay."],
    ["rule_cancel", "cod", "No answer came in time, so the store cancelled it.", null, "There is nothing to pay."],
  ])("%s, %s", (resolution, payment_method, title, stamp, text) => {
    expect(receipt(shopperOrder({ resolution, payment_method }))).toEqual({ title, stamp, text });
  });

  test("names the colour that is sent, not the one that was ordered", () => {
    const { stamp } = receipt(shopperOrder({ resolution: "shopper_send", current_variant_id: "pullover-sage" }));
    expect(stamp?.text).toBe("Sent in Sage");
  });
});

describe("the tape", () => {
  test.each<[Partial<Order>, Status]>([
    [{ hold_until: "2026-12-23T04:10:00Z" }, { look: "turn", text: "Held for you until tomorrow, 09:40" }],
    [{ resolution: "shopper_send", current_variant_id: "pullover-sage" }, { look: "sent", text: "Your answer: send it in Sage" }],
    [{ resolution: "shopper_cancel" }, { look: "stopped", text: "Your answer: cancel" }],
    // Somebody else decided: the sentence that says who is the title of the receipt.
    [{ resolution: "store_release" }, { look: "sent", text: "Sent" }],
    [{ resolution: "not_held" }, { look: "sent", text: "Sent" }],
    [{ resolution: "rule_cancel" }, { look: "stopped", text: "Cancelled" }],
  ])("%o", (change, status) => {
    expect(tape(shopperOrder(change), now, india)).toEqual(status);
  });
});
