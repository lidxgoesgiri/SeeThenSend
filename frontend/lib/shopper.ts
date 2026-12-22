import type { Schema } from "./api/client";
import { shopperStatus, type Status } from "./copy/orders";
import { setAsideText } from "./copy/tryon";
import { rupees, type Zone } from "./format";

type ShopperOrder = Schema<"ShopperOrder">;
type ShopperOption = Schema<"ShopperOption">;

export const optionOf = ({ options }: Pick<ShopperOrder, "options">, variantId: string): ShopperOption | undefined =>
  options.find(({ variant_id }) => variant_id === variantId) ?? options[0];

export const isRunning = (tryon: { status: Schema<"TryOnStatus"> } | null) =>
  tryon?.status === "queued" || tryon?.status === "rendering";

/** What stands next to the caption: a way to a preview, the wait for it, or why there is none. */
export type Preview =
  | "add-photo"
  | "try-colour"
  | "making"
  | "change-photo"
  | "set-aside"
  | "failed"
  | "unavailable"
  | "none";

export function previewOf(
  { can_answer, live_tryon, photo }: Pick<ShopperOrder, "can_answer" | "live_tryon" | "photo">,
  { tryon, picture }: Pick<ShopperOption, "tryon" | "picture">,
): Preview {
  if (!can_answer) return "none";
  if (isRunning(tryon)) return "making";
  if (setAsideText(picture.note)) return "set-aside";
  if (picture.kind === "on_you") return live_tryon.available ? "change-photo" : "none";
  if (tryon?.status === "failed") return "failed";
  if (!live_tryon.available) return live_tryon.reason ? "unavailable" : "none";
  return photo ? "try-colour" : "add-photo";
}

const colourOf = (order: Pick<ShopperOrder, "options" | "current_variant_id">) =>
  optionOf(order, order.current_variant_id)?.color_name ?? "";

const answeredThemselves = (resolution: ShopperOrder["resolution"]) =>
  resolution === "shopper_send" || resolution === "shopper_cancel";

type TapeOrder = Pick<
  ShopperOrder,
  "attention" | "resolution" | "hold_until" | "options" | "current_variant_id"
>;

/** The line across the top. When somebody else decided, the title of the receipt says who and this only says what. */
export function tape(order: TapeOrder, now: Date, zone: Zone = {}): Status {
  const status = shopperStatus(order, colourOf(order), now, zone);
  if (!order.resolution || answeredThemselves(order.resolution)) return status;
  return { ...status, text: status.look === "sent" ? "Sent" : "Cancelled" };
}

/** What a settled order says. Only the shopper's own answer gets a stamp and a thank you. */
export function receipt(
  order: TapeOrder & Pick<ShopperOrder, "first_name" | "store_name" | "payment_method" | "total_inr">,
): { title: string; stamp: Status | null; text: string } {
  const colour = colourOf(order);
  const { look, text: decision } = shopperStatus(order, colour, new Date());
  const isSent = look === "sent";
  const toPay = isSent ? `You pay ${rupees(order.total_inr)} at the door.` : "There is nothing to pay.";
  const payment = order.payment_method === "cod" ? toPay : "";
  if (!answeredThemselves(order.resolution)) return { title: decision, stamp: null, text: payment };
  return {
    title: `Thanks, ${order.first_name}.`,
    stamp: { look, text: isSent ? `Sent in ${colour}` : "Cancelled" },
    text: `${order.store_name} has your answer. ${payment}`.trimEnd(),
  };
}
