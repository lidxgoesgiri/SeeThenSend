import { readdirSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, test } from "vitest";
import { GARMENTS, MAROON, MUSTARD, TEAL } from "@/lib/home";

const CATALOGUE = "../backend/app/catalog/data/images";
const catalogue = readdirSync(CATALOGUE);
const tokens = readFileSync("styles/tokens.css", "utf8");
const token = (name: string) => tokens.match(new RegExp(`--${name}: ([^;]+);`))?.[1] ?? "";

type Colour = [number, number, number];
const rgb = (hex: string): Colour => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Colour;
/** In the steps of 0 to 255 that a file counts in. Five of them are hard to see, even side by side. */
const difference = (one: Colour, other: Colour) => Math.max(...one.map((value, i) => Math.abs(value - other[i]!)));

/** The colour that styles/proof.css draws at a height between 0 and 1. */
function drawn(name: string, height: number): Colour {
  const stops = token(name).split(", ").map((stop, i) => {
    const [hex = "", at] = stop.split(" ");
    return { colour: rgb(hex), at: at ? parseFloat(at) / 100 : Math.sign(i) };
  });
  const next = Math.max(1, stops.findIndex(({ at }) => at >= height));
  const [above, below] = [stops[next - 1]!, stops[next]!];
  const share = (height - above.at) / (below.at - above.at);
  return above.colour.map((value, i) => value + (below.colour[i]! - value) * share) as Colour;
}

/** The colours down the left and the right side of a picture, each the average of a small field. */
async function sides(file: string) {
  const [width, height] = [60, 80];
  const data = await sharp(file).resize(width, height, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const side = (x: number) =>
    Array.from({ length: height }, (_, y) => ({
      at: (y + 0.5) / height,
      colour: [...data.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)] as Colour,
    }));
  return { left: side(0), right: side(width - 1) };
}

/** The largest step between a picture and what goes on beside it. `kept`: how much of the whole height it shows. */
async function step(file: string, studio: "model" | "sample", kept = 1) {
  const { left, right } = await sides(file);
  const at = (side: "left" | "right", all: typeof left) =>
    all.map(({ at, colour }) => difference(colour, drawn(`${studio}-${side}`, at * kept)));
  return Math.max(...at("left", left), ...at("right", right));
}

test("a recorded try-on goes on beside its picture without a line", async () => {
  const recorded = catalogue.filter((name) => /--(model|sample)\.jpg$/.test(name));
  expect(recorded.length).toBeGreaterThan(8);
  for (const name of recorded) {
    expect(await step(`${CATALOGUE}/${name}`, name.includes("--sample") ? "sample" : "model"), name).toBeLessThan(8);
  }
});

test("so does a garment on its own", async () => {
  const garments = catalogue.filter((name) => /^(dress|kurta|pullover|tee)-[a-z]+\.jpg$/.test(name));
  expect(garments).toHaveLength(8);
  for (const name of garments) {
    const { left, right } = await sides(`${CATALOGUE}/${name}`);
    for (const { colour } of [...left, ...right]) expect(difference(colour, rgb(token("cloth"))), name).toBeLessThan(2);
  }
});

test("the pictures of the home page have the size they say, and even less of a line", async () => {
  const worn = [TEAL, MAROON, MUSTARD, ...GARMENTS.map(({ worn }) => worn)];
  for (const { url, width, height } of [...worn, ...GARMENTS.map(({ photo }) => photo)]) {
    expect(await sharp(`public${url}`).metadata(), url).toMatchObject({ width, height });
  }
  for (const { url, width, height } of worn) {
    expect(await step(`public${url}`, "model", (0.75 * height) / width), url).toBeLessThan(4);
  }
});
