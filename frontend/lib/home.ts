import type { Schema } from "./api/client";

/** What the home page shows without asking the server. Tests hold it against the catalogue and the demo store.
 *  scripts/home-pictures.mjs makes the files. */
const picture = (name: string, alt: string): Schema<"ImageRef"> => ({
  url: `/hero/${name}.jpg`,
  width: 720,
  height: 960,
  alt,
  ai_generated: true,
});

const worn = (id: string, garment: string) =>
  picture(`${id}-worn`, `AI-generated try-on: a model wearing the ${garment}`);

const onModel = (image: Schema<"ImageRef">): Schema<"Picture"> => ({
  kind: "on_model",
  image,
  note: null,
  recorded_at: null,
});

const garment = (id: string, title: string, colour: string, price: string) => ({
  id,
  title,
  colour,
  price,
  photo: picture(id, `AI-generated picture: ${title.toLowerCase()} in ${colour.toLowerCase()}`),
  worn: worn(id, `${title.toLowerCase()} in ${colour.toLowerCase()}`),
});

/** The three that are laid out as a shop photo and turn into the garment being worn. */
export const GARMENTS = [
  garment("tee-rust", "Everyday crew tee", "Rust", "₹599"),
  garment("dress-cobalt", "A-line midi dress", "Cobalt", "₹1,799"),
  garment("pullover-sage", "Relaxed knit pullover", "Sage", "₹1,499"),
];

export const TEAL = worn("kurta-teal", "festive cotton kurta in teal");
export const MAROON = worn("kurta-maroon", "festive cotton kurta in maroon");
export const MUSTARD = worn("dress-mustard", "a-line midi dress in mustard");

const colour = (variant_id: string, color_name: string, color_hex: string, image: Schema<"ImageRef">) => ({
  variant_id,
  color_name,
  color_hex,
  picture: onModel(image),
  sample: null,
  tryon: null,
});

/** The order in the opening, which waits in every demo store too. Its clock stands still, so the page can be drawn once
 *  for everybody. */
export const SAMPLE = {
  now: new Date("2026-12-22T04:10:00Z"),
  zone: { timeZone: "Asia/Kolkata" },
  customer: { name: "Neha", city: "Nashik" },
  title: "Festive cotton kurta",
  order: {
    number: 1005,
    store_name: "Loom & Lane",
    first_name: "Neha",
    attention: "none",
    resolution: null,
    payment_method: "cod",
    total_inr: 1299,
    hold_until: "2026-12-23T04:10:00Z",
    ordered_variant_id: "kurta-teal",
    current_variant_id: "kurta-teal",
    options: [
      colour("kurta-teal", "Teal", "#1F6F78", TEAL),
      colour("kurta-maroon", "Maroon", "#7A1F2B", MAROON),
    ],
  } satisfies Partial<Schema<"ShopperOrder">>,
};
