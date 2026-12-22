import "@/styles/scenes/wont-do.css";
import { ArrowRight } from "lucide-react";

const CLAIMS = [
  { claim: "It will fit you", truth: "It shows how it looks, not how it fits." },
  { claim: "We take the payment", truth: "Cash stays at the door." },
  {
    claim: "We keep your photo",
    truth:
      "Deleted 24 hours after you answer, or after 7 days at the latest. Clothsy AI keeps its copy for up to 35 days.",
  },
  { claim: "The colour is always right", truth: "We measure it and set aside the pictures that drift." },
  { claim: "It moves real parcels", truth: "Holding works here. No courier is connected yet." },
];

/** What somebody might expect is crossed out, and what is true stands next to it. */
export const WontDo = () => (
  <section id="wont" className="wont overflow-x-clip px-(--side) py-(--section)">
    <h2 data-enter="" className="mb-7 text-section md:mb-10">
      What it won&apos;t do
    </h2>
    <ul>
      {CLAIMS.map(({ claim, truth }) => (
        <li
          key={claim}
          className="relative grid items-center gap-2.5 py-7.5 text-[clamp(1.25rem,2.1vw,1.75rem)] leading-tight tracking-[-0.02em] md:grid-cols-[1fr_clamp(76px,9vw,136px)_1fr] md:gap-0"
        >
          <span data-enter="" className="crease absolute inset-x-0 top-0 h-px bg-ink" />
          <p className="claim justify-self-start text-caption">
            <span className="sr-only">We don&apos;t claim: </span>
            {claim}
          </p>
          <span className="rotate-90 justify-self-start md:rotate-0 md:justify-self-center">
            <ArrowRight aria-hidden className="arrow size-7.5 md:size-10" strokeWidth={1.75} />
          </span>
          <p className="truth font-semibold">{truth}</p>
        </li>
      ))}
    </ul>
  </section>
);
