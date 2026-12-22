import type { Schema } from "../client";
import { catalog } from "./catalog";
import { image } from "./pictures";

type ShopperOrder = Schema<"ShopperOrder">;
type ShopperOption = Schema<"ShopperOption">;
type TryOn = Schema<"TryOn">;

const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

/** The same words as CONSENT_TEXT in backend/app/platform/config.py. */
const consent: Schema<"Consent"> = {
  version: "sample",
  text: "I am 18 or older and this is a photo of me. I agree that it is sent to Clothsy AI to create a preview of me wearing this item. Anyone who has this link, including the store that sent it, can see these pictures. SeeThenSend deletes my photo and the previews 24 hours after I answer (24 hours from now if I already have), or after 7 days at the latest, and I can delete them here at any time. Database backups may keep a copy for a short time after that. Clothsy AI keeps its own copy for up to 35 days.",
};

const garmentOnly = (variant: Schema<"Variant">): Schema<"Picture"> => ({
  kind: "garment",
  image: variant.garment,
  note: null,
  recorded_at: null,
});

const pullovers = catalog().products.find(({ id }) => id === "pullover")?.variants ?? [];
const options = (change: (variant: Schema<"Variant">) => Partial<ShopperOption> = () => ({})): ShopperOption[] =>
  pullovers.map((variant) => ({
    variant_id: variant.id,
    color_name: variant.color_name,
    color_hex: variant.color_hex,
    picture: variant.on_model ?? garmentOnly(variant),
    sample: variant.on_sample,
    tryon: null,
    ...change(variant),
  }));

/** Order 1002 waits for Meera's answer. Every other state is written as what differs from it. */
export const shopperOrder = (change: Partial<ShopperOrder> = {}): ShopperOrder => ({
  number: 1002,
  store_name: "Loom & Lane",
  first_name: "Meera",
  status: "on_hold",
  attention: "none",
  resolution: null,
  payment_method: "cod",
  total_inr: 1499,
  hold_until: inHours(22),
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

const settled = (resolution: NonNullable<Schema<"Resolution">>, change: Partial<ShopperOrder> = {}) => ({
  status: resolution.endsWith("cancel") ? ("cancelled" as const) : ("released" as const),
  resolution,
  can_answer: false,
  live_tryon: { available: false, reason: null, needs_code: false, remaining: 0 },
  ...change,
});

const photo = { delete_after: inHours(7 * 24) };
const closed = (reason: NonNullable<Schema<"LiveReason">>): Partial<ShopperOrder> => ({
  live_tryon: { available: false, reason, needs_code: false, remaining: 0 },
});

const PLUM = "pullover-plum";
const onYou = image(
  "pullover",
  pullovers[0]?.color_hex ?? "",
  "AI-generated try-on: the relaxed knit pullover in plum on your photo",
  "shopper",
);

/** An order whose plum was tried on; `outcome` is how that went. */
function tried(id: string, outcome: Partial<TryOn>, picture: Partial<Schema<"Picture">> = {}) {
  const tryOn: TryOn = {
    id,
    variant_id: PLUM,
    status: "ready",
    elapsed_ms: 21_000,
    poll_after_ms: null,
    image: null,
    verdict: null,
    drift_de00: null,
    error: null,
    ...outcome,
  };
  const order: Partial<ShopperOrder> = {
    photo,
    live_tryon: { available: true, reason: null, needs_code: false, remaining: 1 },
    options: options((variant) =>
      variant.id === PLUM
        ? {
            tryon: { id, status: tryOn.status },
            picture: { ...(variant.on_model ?? garmentOnly(variant)), ...picture },
          }
        : {},
    ),
  };
  return { order, tryOn };
}

const failed = (id: string, code: NonNullable<TryOn["error"]>["code"], message: string, action: "retry" | "new_photo" | "none") =>
  tried(id, { status: "failed", error: { code, message, action } });

const PREVIEWS = {
  tried: tried("tried", { image: onYou, verdict: "match", drift_de00: 3.1 }, { kind: "on_you", image: onYou, recorded_at: null }),
  unchecked: tried(
    "unchecked",
    { image: onYou, verdict: "unmeasured" },
    { kind: "on_you", image: onYou, recorded_at: null, note: "color_unchecked" },
  ),
  shifted: tried("shifted", { image: onYou, verdict: "shifted", drift_de00: 14.2 }, { note: "color_shifted" }),
  shortened: tried("shortened", { image: onYou, verdict: "shortened", drift_de00: 1.1 }, { note: "sleeves_shortened" }),
  making: tried("making", { status: "rendering", elapsed_ms: 14_000, poll_after_ms: 2500 }),
  retry: failed("retry", "engine-failed", "This preview did not work out. Please try again.", "retry"),
  "new-photo": failed(
    "new-photo",
    "photo-rejected",
    "This photo did not work. Please use a clear photo of one standing person.",
    "new_photo",
  ),
  "gave-up": failed("gave-up", "garment-unsupported", "Previews of this garment are not possible right now.", "none"),
};

/** The state is the token: /o#late shows the order that got no answer in time. */
const STATES: Record<string, Partial<ShopperOrder>> = {
  waiting: {},
  "one-colour": { options: options().slice(0, 1) },
  "garment-only": { options: options((variant) => ({ picture: garmentOnly(variant), sample: null })) },
  address: { attention: "address" },
  late: { attention: "no_answer", hold_until: inHours(-1) },
  long: {
    first_name: "Venkatanarasimharajuvaripeta",
    product: { id: "pullover", title: "Relaxed knit pullover with a very long name for one line" },
    address: { line: "Flat 1203, Tower B, Prestige Lakeside Habitat, Whitefield Main Road", city: "Thiruvananthapuram" },
  },
  sent: settled("shopper_send"),
  "sent-prepaid": settled("shopper_send", { payment_method: "prepaid" }),
  "sent-with-photo": { ...PREVIEWS.tried.order, ...settled("shopper_send"), photo: { delete_after: inHours(24) } },
  cancelled: settled("shopper_cancel"),
  "store-sent": settled("store_release"),
  "store-cancelled": settled("store_cancel"),
  "rule-sent": settled("rule_release"),
  "rule-cancelled": settled("rule_cancel"),
  "not-held": settled("not_held", { payment_method: "prepaid", hold_until: null }),
  ...Object.fromEntries(Object.entries(PREVIEWS).map(([state, { order }]) => [state, order])),
  code: { live_tryon: { available: true, reason: null, needs_code: true, remaining: 2 } },
  off: closed("off"),
  "order-cap": closed("order_cap"),
  "workspace-cap": closed("workspace_cap"),
  "no-credits": closed("no_credits"),
  "engine-down": closed("engine_down"),
};

export const SHOPPER_STATES = Object.keys(STATES);

export function shopperState(token: string | undefined): ShopperOrder | undefined {
  const change = token === undefined ? undefined : STATES[token];
  return change && shopperOrder(change);
}

export const sampleTryOn = (id: string) => Object.values(PREVIEWS).find(({ tryOn }) => tryOn.id === id)?.tryOn;
