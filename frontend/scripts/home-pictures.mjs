// Makes the pictures of the home page out of the catalogue's: cut closer to the garment, light enough for a slow phone,
// and still labelled as made by AI. Run it here in frontend/ when the catalogue gets new pictures.
import sharp from "sharp";

const CATALOGUE = "../backend/app/catalog/data/images";
const ALL = { left: 0, top: 0, width: 1200, height: 1600 };
// The model stands in the same place in every try-on, so all of them are cut alike: from the head to below the hem.
const LONG = { left: 125, top: 60, width: 960, height: 1280 };
const SHORT = { left: 245, top: 60, width: 720, height: 960 };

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

for (const [name, source, cut] of PICTURES) {
  const picture = sharp(`${CATALOGUE}/${source}.jpg`).extract(cut).resize(720, 960);
  const { size } = await picture.keepXmp().jpeg({ quality: 82, mozjpeg: true }).toFile(`public/hero/${name}.jpg`);
  console.log(`${name}.jpg ${Math.round(size / 1000)} kB`);
}
