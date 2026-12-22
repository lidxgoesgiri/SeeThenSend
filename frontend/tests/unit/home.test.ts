import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { GARMENTS, SAMPLE } from "@/lib/home";
import { rupees } from "@/lib/format";
import { storeStatus } from "@/lib/copy/orders";
import { receipt, tape } from "@/lib/shopper";

type Book = { products: { id: string; title: string; price_inr: number; variants: { id: string; color_name: string; color_hex: string }[] }[] };
const book: Book = JSON.parse(readFileSync("../backend/app/catalog/data/catalog.json", "utf8"));

test("the home page shows what the demo store sells, at its prices", () => {
  const sold = book.products.flatMap(({ title, price_inr, variants }) =>
    variants.map(({ id, color_name }) => ({ id, title, colour: color_name, price: rupees(price_inr) })),
  );
  for (const { id, title, colour, price } of GARMENTS) expect(sold).toContainEqual({ id, title, colour, price });
  for (const { variant_id, color_name, color_hex } of SAMPLE.order.options) {
    const variant = book.products.flatMap(({ variants }) => variants).find(({ id }) => id === variant_id);
    expect(variant).toMatchObject({ color_name, color_hex });
  }
});

test("every picture it names is there, and those made by AI say so", () => {
  const pictures = [
    ...GARMENTS.flatMap(({ photo, worn }) => [photo, worn]),
    ...SAMPLE.order.options.map(({ picture }) => picture.image),
  ];
  for (const { url, alt } of pictures) {
    expect(existsSync(`public${url}`), url).toBe(true);
    expect(alt).toMatch(url.includes("-worn") ? /^AI-generated try-on: a model wearing the / : / in (rust|cobalt|teal)$/);
  }
});

test("the example order reads like the ones in the store", () => {
  const { order, customer, now, zone } = SAMPLE;
  expect(tape(order, now, zone).text).toBe("Held for you until tomorrow, 09:40");
  expect(storeStatus({ ...order, customer, message_sent_at: "sent" }).text).toBe("Waiting for Meera");
  const answered = { ...order, resolution: "shopper_send" as const };
  expect(storeStatus({ ...answered, customer, message_sent_at: "sent" }).text).toBe("Meera said send");
  expect(receipt(answered)).toEqual({
    title: "Thanks, Meera.",
    stamp: { look: "sent", text: "Sent in Plum" },
    text: "Loom & Lane has your answer. You pay ₹1,499 at the door.",
  });
});
