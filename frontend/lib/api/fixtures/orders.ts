import type { Schema } from "../client";
import { catalog } from "./catalog";

const HOUR = 3_600_000;

const consent: Schema<"Consent"> = {
  version: "sample",
  text: "I am 18 or older, this is a photo of me, and I agree that it is sent to Clothsy AI to make my preview.",
};

const options = (): Schema<"ShopperOption">[] =>
  (catalog().products.find(({ id }) => id === "pullover")?.variants ?? []).map((variant) => ({
    variant_id: variant.id,
    color_name: variant.color_name,
    color_hex: variant.color_hex,
    picture: variant.on_model ?? { kind: "garment", image: variant.garment, note: null, recorded_at: null },
    sample: variant.on_sample,
    tryon: null,
  }));

/** Order 1002 waits for Meera's answer. Every other state is written as what differs from it. */
export const shopperOrder = (change: Partial<Schema<"ShopperOrder">> = {}): Schema<"ShopperOrder"> => ({
  number: 1002,
  store_name: "Loom & Lane",
  first_name: "Meera",
  status: "on_hold",
  attention: "none",
  resolution: null,
  payment_method: "cod",
  total_inr: 1499,
  hold_until: new Date(Date.now() + 22 * HOUR).toISOString(),
  address: { line: "14 Lake View Road", city: "Pune" },
  product: { id: "pullover", title: "Relaxed knit pullover" },
  ordered_variant_id: "pullover-plum",
  current_variant_id: "pullover-plum",
  options: options(),
  photo: null,
  live_tryon: { available: true, reason: null, needs_code: false, remaining: 2 },
  can_answer: true,
  consent,
  ...change,
});
