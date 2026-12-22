import "@/styles/scenes/hundred-orders.css";
import type { CSSProperties } from "react";

const GRIDS = [
  { missed: 24, share: "24.15%", name: "Cash on delivery" },
  { missed: 4, share: "3.61%", name: "Prepaid" },
];
const SOURCE =
  "https://indiaipo.jpmorgan.com/content/dam/jpmorgan/documents/india-private-limited/meesho-limited-price-band-ad.pdf";

const PLACES = Array.from({ length: 100 }, (_, i) => ({ column: i % 10, row: Math.floor(i / 10) }));
const at = (place: number) => place * 20 + 3;
const OUTLINES = PLACES.map(({ column, row }) => `M${at(column)} ${at(row)}h14v14h-14z`).join("");

/** What the problem costs, as squares to count. */
export const HundredOrders = () => (
  <section
    id="why"
    className="grid gap-x-14 bg-paper px-(--side) py-(--section) xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:grid-rows-[auto_1fr]"
  >
    <h2 data-enter="" className="max-w-[18ch] text-section">
      Out of 100 orders, this many were not delivered.
    </h2>
    <div className="mt-9 grid grid-cols-2 gap-[clamp(24px,5vw,72px)] md:mt-14 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-0">
      {GRIDS.map(({ missed, share, name }) => (
        <div key={name} className="hundred">
          <svg viewBox="0 0 200 200" aria-hidden className="w-full max-w-90">
            <path d={OUTLINES} className="fill-none stroke-control" />
            {PLACES.slice(0, missed).map(({ column, row }) => (
              <rect
                key={`${column} ${row}`}
                x={at(column) - 0.5}
                y={at(row) - 0.5}
                width="15"
                height="15"
                className="square fill-ink"
                style={{ "--when": (column * 0.07 + row * 0.03).toFixed(2) } as CSSProperties}
              />
            ))}
          </svg>
          <p className="mt-5 text-section">{share}</p>
          <p>{name}</p>
        </div>
      ))}
    </div>
    <div className="mt-7">
      <p className="max-w-[62ch] text-small text-caption">
        One large Indian marketplace reported delivering 75.85% of its shipped cash-on-delivery orders and 96.39% of its
        prepaid ones (April to September 2025). The filled squares are the rest.
      </p>
      <a href={SOURCE} className="inline-flex min-h-11 items-center text-small font-medium">
        Source: its share offer notice
      </a>
    </div>
  </section>
);
