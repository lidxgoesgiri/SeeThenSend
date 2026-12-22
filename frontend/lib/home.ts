import type { Schema } from "./api/client";

/** What the home page shows without asking the server. A test holds it against the catalogue. */
const picture = (name: string, alt: string): Schema<"ImageRef"> => ({
  url: `/hero/${name}.jpg`,
  width: 900,
  height: 1200,
  alt,
  ai_generated: name.endsWith("-worn"),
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
  photo: picture(id, `${title} in ${colour.toLowerCase()}`),
  worn: worn(id, `${title.toLowerCase()} in ${colour.toLowerCase()}`),
});

/** The three that are laid out as a shop photo and turn into the garment being worn. */
export const GARMENTS = [
  garment("tee-rust", "Everyday crew tee", "Rust", "₹599"),
  garment("dress-cobalt", "A-line midi dress", "Cobalt", "₹1,799"),
  garment("kurta-teal", "Festive cotton kurta", "Teal", "₹1,299"),
];

export const PLUM = worn("pullover-plum", "relaxed knit pullover in plum");
export const SAGE = worn("pullover-sage", "relaxed knit pullover in sage");
export const MUSTARD = worn("dress-mustard", "a-line midi dress in mustard");

const colour = (variant_id: string, color_name: string, color_hex: string, image: Schema<"ImageRef">) => ({
  variant_id,
  color_name,
  color_hex,
  picture: onModel(image),
  sample: null,
  tryon: null,
});

/** The order in the opening. Its clock stands still, so the page can be drawn once for everybody. */
export const SAMPLE = {
  now: new Date("2026-12-22T04:10:00Z"),
  zone: { timeZone: "Asia/Kolkata" },
  customer: { name: "Meera", city: "Pune" },
  title: "Relaxed knit pullover",
  order: {
    number: 1002,
    store_name: "Loom & Lane",
    first_name: "Meera",
    attention: "none",
    resolution: null,
    payment_method: "cod",
    total_inr: 1499,
    hold_until: "2026-12-23T04:10:00Z",
    ordered_variant_id: "pullover-plum",
    current_variant_id: "pullover-plum",
    options: [
      colour("pullover-plum", "Plum", "#6B3A6B", PLUM),
      colour("pullover-sage", "Sage", "#8FA58A", SAGE),
    ],
  } satisfies Partial<Schema<"ShopperOrder">>,
};
