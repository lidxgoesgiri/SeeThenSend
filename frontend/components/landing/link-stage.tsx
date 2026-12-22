import { Picture } from "@/components/proof/picture";
import { MAROON, TEAL } from "@/lib/home";
import { order } from "@/lib/motion/order";

/** Its middle fills the wider frame of a phone, where all of it would be too small to read. */
const DRAWING = "absolute inset-0 size-full bg-ground";

/** What the shop sent, drawn small: a few lines and a link. */
const Message = () => (
  <svg viewBox="0 0 300 410" preserveAspectRatio="xMidYMid slice" aria-hidden className={DRAWING}>
    <path d="M24 108h252v170H24z" className="fill-paper" />
    <path d="M46 142h190M46 166h166M46 190h198" strokeWidth="8" className="stroke-on-dark" />
    <path d="M46 232h150" strokeWidth="10" className="stroke-ink" />
    <path d="M46 246h150" strokeWidth="2" className="stroke-ink" />
  </svg>
);

/** The shopper's three ways to answer, drawn small. */
const Answers = () => (
  <svg viewBox="0 0 300 410" preserveAspectRatio="xMidYMid slice" aria-hidden className={DRAWING} textAnchor="middle">
    <path d="M24 118h252v58H24z" className="fill-ink" />
    <path d="M24.5 190.500h251v54h-251zM24.5 258.500h251v54h-251z" className="fill-paper stroke-control" />
    <g fontSize="21" fontWeight="700" className="fill-ink">
      <text x="150" y="154" className="fill-paper">
        Send it in Maroon
      </text>
      <text x="150" y="225">Send it in Teal</text>
      <text x="150" y="293">Cancel my order</text>
    </g>
  </svg>
);

const PIECES = [
  { title: "The message", text: "Sent by the store. It opens in any browser.", picture: <Message /> },
  {
    title: "The garment, worn",
    text: "AI-generated try-on on a model, or on them.",
    picture: <Picture image={MAROON} kind="on_model" loading="lazy" />,
  },
  {
    title: "The other colour",
    text: "Same price. One tap to swap.",
    picture: <Picture image={TEAL} kind="on_model" loading="lazy" />,
  },
  { title: "The answer", text: "Send it, change it or cancel it.", picture: <Answers /> },
];

/** The shopper's link, unfolded like a leaflet. */
export const LinkStage = () => (
  <div className="second">
    <div className="stage on-ink sticky top-0 flex items-center bg-ink text-paper">
      <div className="w-full px-(--side) pt-16 pb-5 md:py-14">
        <div className="grid items-end gap-x-10 gap-y-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <h2 className="max-w-[26ch] text-section">One link. The shopper sees it, picks the colour and answers.</h2>
          <p className="max-w-[40ch] text-on-dark">
            No app and no account. It opens in the browser they already have.
          </p>
        </div>
        <ol
          className="mt-5 flex flex-col gap-(--gap) perspective-[1600px] [--gap:8px] md:mt-10 md:flex-row md:[--gap:0px]"
          style={order(undefined, PIECES.length)}
        >
          {PIECES.map(({ title, text, picture }, i) => (
            <li
              key={title}
              className="piece grid grid-cols-[40%_minmax(0,1fr)] items-center gap-3.5 md:flex-1 md:grid-cols-1 md:content-start"
              style={order(i)}
            >
              {/* A low window gets lower pictures: the whole stage is seen at once. */}
              <div className="relative aspect-4/3 w-full overflow-hidden bg-photo md:aspect-[3/4.1] md:max-h-[calc(100svh-23.5rem)]">
                {picture}
                <span className="shade" />
              </div>
              <div>
                <h3 className="font-bold md:text-lead">{title}</h3>
                <p className="text-small text-on-dark md:pr-3.5">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-small text-on-dark">Pictures are AI-generated try-ons.</p>
      </div>
    </div>
  </div>
);
