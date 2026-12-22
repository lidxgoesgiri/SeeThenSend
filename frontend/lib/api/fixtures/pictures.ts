import type { Schema } from "../client";

/** Drawn stand-ins for the garments and the people, so every state can be seen without a photo of anybody. */

export type Cut = "kurta" | "tee" | "dress" | "pullover";
type Wearer = "model" | "shopper";

const shade = (opacity: number) => `rgba(0,0,0,${opacity})`;
const light = (opacity: number) => `rgba(255,255,255,${opacity})`;
/** Only the left half is written down. It reaches 0.6 past the middle so that no gap shows. */
const mirrored = (half: string) => `${half}<g transform="matrix(-1 0 0 1 300 0)">${half}</g>`;

const CUTS: Record<Cut, { outline: string; seams: string }> = {
  pullover: {
    outline: "M150.6 112Q132 110 119 96L88 107Q70 113 64 134L42 234 71 242 90 172V262Q120 270 150.6 270Z",
    seams: `<path d="M119 96Q132 111 150.6 112" stroke="${shade(0.22)}" stroke-width="8"/><path d="M90 252Q120 260 150.6 260V270Q120 270 90 262ZM45 222L74.5 230 71 242 42 234Z" fill="${shade(0.17)}"/><path d="M90 172L93 128" stroke="${shade(0.2)}" stroke-width="2"/><path d="M106 132V250M122 134V254M138 134V256" stroke="${light(0.09)}" stroke-width="4"/>`,
  },
  tee: {
    outline: "M150.6 110Q132 108 120 96L88 107Q72 113 64 130L47 166 80 181 92 156V254Q120 260 150.6 260Z",
    seams: `<path d="M120 96Q132 108 150.6 110" stroke="${shade(0.2)}" stroke-width="5"/><path d="M50 159L83 174M92 246Q120 252 150.6 252M92 156L95 126" stroke="${shade(0.2)}" stroke-width="2"/>`,
  },
  dress: {
    outline: "M150.6 120Q132 115 121 96L103 101Q98 118 94 138 104 160 108 184 92 260 70 326 110 342 150.6 342Z",
    seams: `<path d="M121 96Q132 115 150.6 120" stroke="${shade(0.18)}" stroke-width="4"/><path d="M108 184Q130 190 150.6 190M126 192Q118 260 106 334M142 192Q140 270 134 340" stroke="${shade(0.16)}" stroke-width="2"/>`,
  },
  kurta: {
    outline: "M150.6 108Q134 106 121 96L89 107Q71 113 66 132L46 232 74 238 92 170 85 318Q118 324 150.6 324Z",
    seams: `<path d="M121 96Q134 106 150.6 108" stroke="${shade(0.2)}" stroke-width="5"/><path d="M145 109H150.6V180H145Z" fill="${shade(0.2)}"/><path d="M85.6 306Q118 312 150.6 312V324Q118 324 85 318ZM48.2 221L77 227 74 238 46 232Z" fill="${light(0.26)}"/><path d="M88.5 246L92 306" stroke="${shade(0.25)}" stroke-width="2"/>`,
  },
};

const HAIR = `<path d="M150 14c25 0 34 18 33 42 0 20-2 34-8 44h-50c-6-10-8-24-8-44-1-24 8-42 33-42z" fill="#4a3a32"/>`;
const HANGER = `<path d="M150 88V80q0-8 8-8" fill="none" stroke="#767676" stroke-width="3"/>`;
const COLLAR = "M119 96Q150 90 181 96 168 113 150 114 132 113 119 96Z";

const person = (wearer: Wearer) =>
  `<g fill="${wearer === "shopper" ? "#b79f8c" : "#cbc6c0"}">${wearer === "shopper" ? HAIR : ""}<path d="M150 24c16 0 25 12 25 29 0 19-11 34-25 34s-25-15-25-34c0-17 9-29 25-29z"/><path d="M139 78h22v28l24 10h-70l24-10z"/>${mirrored(
    '<path d="M139 98L92 108 94 158 104 240H150.6V98Z"/><path d="M92 108Q70 114 66 142L48 236Q45 252 52 260 62 262 67 250L74 238 94 158ZM104 236H150.6V290L142 392H112Z"/>',
  )}</g>`;

const garment = (cut: Cut, hex: string) =>
  `<g fill="${hex}">${mirrored(`<path d="${CUTS[cut].outline}"/>`)}</g><g fill="none">${mirrored(CUTS[cut].seams)}</g>${
    cut === "kurta"
      ? `<g fill="${light(0.75)}"><circle cx="150" cy="126" r="2.4"/><circle cx="150" cy="144" r="2.4"/><circle cx="150" cy="162" r="2.4"/></g>`
      : ""
  }`;

function drawing(cut: Cut, hex: string, wearer?: Wearer): string {
  const behind = wearer
    ? person(wearer)
    : `${HANGER}<path d="${COLLAR}" fill="${hex}"/><path d="${COLLAR}" fill="${shade(0.42)}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="900" height="1200"><path fill="#ececec" d="M0 0h300v400H0z"/>${behind}${garment(cut, hex)}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function image(cut: Cut, hex: string, alt: string, wearer?: Wearer): Schema<"ImageRef"> {
  return { url: drawing(cut, hex, wearer), width: 900, height: 1200, alt, ai_generated: wearer !== undefined };
}
