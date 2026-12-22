// Makes the pictures of the home page out of the catalogue's: cut closer to the garment, light enough for a slow phone,
// and still labelled as made by AI. Run it here in frontend/ when the catalogue gets new pictures.
import { readFileSync } from "node:fs";
import sharp from "sharp";

const CATALOGUE = "../backend/app/catalog/data/images";
// The model stands in the same place in every try-on, so all of them are cut alike: some way below the hem, and never at
// the sides, because a wide frame has room for the studio. `rows` of the 1600 are kept. The sizes are in lib/home.ts too.
const ALL = { rows: 1600, width: 720, height: 960 };
const LONG = { rows: 1360, width: 900, height: 1020 };
const SHORT = { rows: 1020, width: 1080, height: 918 };

const PICTURES = [
  ["kurta-teal-worn", "kurta-teal--model", LONG],
  ["kurta-maroon-worn", "kurta-maroon--model", LONG],
  ["tee-rust", "tee-rust", ALL],
  ["tee-rust-worn", "tee-rust--model", SHORT],
  ["dress-cobalt", "dress-cobalt", ALL],
  ["dress-cobalt-worn", "dress-cobalt--model", LONG],
  ["pullover-sage", "pullover-sage", ALL],
  ["pullover-sage-worn", "pullover-sage--model", SHORT],
  ["dress-mustard-worn", "dress-mustard--model", LONG],
];

/** The wall at both sides, on its way into the colours that styles/proof.css goes on with, so that no line is seen. */
function walls(width, height, wholeHeight) {
  const tokens = readFileSync("styles/tokens.css", "utf8");
  const wall = (side, edge, inside) => {
    const colours = tokens.match(new RegExp(`--model-${side}: (.+);`))[1].split(", ");
    const stops = colours.map((stop, i) => stop.split(" ").concat(i ? "100%" : "0%"));
    return `
      <linearGradient id="${side}" gradientUnits="userSpaceOnUse" x2="0" y2="${wholeHeight}">
        ${stops.map(([colour, at]) => `<stop offset="${at}" stop-color="${colour}"/>`).join("")}
      </linearGradient>
      <linearGradient id="${side}-fades" x1="${edge}" x2="${inside}"><stop stop-color="#fff"/><stop offset="1"/></linearGradient>
      <mask id="${side}-mask"><rect width="100%" height="100%" fill="url(#${side}-fades)"/></mask>
      <rect width="100%" height="100%" fill="url(#${side})" mask="url(#${side}-mask)"/>`;
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  return Buffer.from(`${svg}${wall("left", 0, 0.12)}${wall("right", 1, 0.88)}</svg>`);
}

for (const [name, source, { rows, width, height }] of PICTURES) {
  const picture = sharp(`${CATALOGUE}/${source}.jpg`).extract({ left: 0, top: 0, width: 1200, height: rows }).resize(width, height);
  if (source.endsWith("--model")) picture.composite([{ input: walls(width, height, (height * 1600) / rows) }]);
  const { size } = await picture.keepXmp().jpeg({ quality: 82, mozjpeg: true }).toFile(`public/hero/${name}.jpg`);
  console.log(`${name}.jpg ${Math.round(size / 1000)} kB`);
}
