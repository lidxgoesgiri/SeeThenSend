import type { Schema } from "../client";
import { image, type Cut } from "./pictures";

const DAY = 86_400_000;

type Line = { cut: Cut; title: string; price_inr: number; colours: readonly (readonly [string, string])[] };

/** The same eight garments as backend/app/catalog/data/catalog.json. */
const LINES: readonly Line[] = [
  { cut: "kurta", title: "Festive cotton kurta", price_inr: 1299, colours: [["Teal", "#1F6F78"], ["Maroon", "#7A1F2B"]] },
  { cut: "tee", title: "Everyday crew tee", price_inr: 599, colours: [["Rust", "#B5532A"], ["Forest", "#2F5D3A"]] },
  { cut: "dress", title: "A-line midi dress", price_inr: 1799, colours: [["Mustard", "#C9962B"], ["Cobalt", "#2F55A4"]] },
  {
    cut: "pullover",
    title: "Relaxed knit pullover",
    price_inr: 1499,
    colours: [
      ["Plum", "#6B3A6B"],
      ["Sage", "#8FA58A"],
    ],
  },
];

const words = (title: string, colour: string) =>
  `${title.charAt(0).toLowerCase()}${title.slice(1)} in ${colour.toLowerCase()}`;

function variant({ cut, title }: Line, [colour, hex]: readonly [string, string]): Schema<"Variant"> {
  const recorded_at = new Date(Date.now() - DAY).toISOString();
  const worn = (kind: "on_model" | "on_sample", who: string): Schema<"Picture"> => ({
    kind,
    image: image(cut, hex, `AI-generated try-on: ${who} wearing the ${words(title, colour)}`, "model"),
    note: null,
    recorded_at,
  });
  return {
    id: `${cut}-${colour.toLowerCase()}`,
    color_name: colour,
    color_hex: hex,
    in_stock: true,
    garment: image(cut, hex, `${title} in ${colour.toLowerCase()}`),
    on_model: worn("on_model", "a model"),
    on_sample: worn("on_sample", "an example shopper"),
  };
}

export const catalog = (): Schema<"Catalog"> => ({
  store_name: "Loom & Lane",
  currency: "INR",
  products: LINES.map((line) => ({
    id: line.cut,
    title: line.title,
    price_inr: line.price_inr,
    variants: line.colours.map((colour) => variant(line, colour)),
  })),
});
