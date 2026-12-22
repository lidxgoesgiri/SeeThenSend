import "@/styles/scenes/how-it-works.css";
import { Picture } from "@/components/proof/picture";
import { ProofFrame } from "@/components/proof/proof-frame";
import { labelOf } from "@/components/proof/label";
import { AI_CAPTION } from "@/lib/copy/tryon";
import { rupees } from "@/lib/format";
import { SAMPLE, TEAL } from "@/lib/home";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    title: "An order comes in",
    text: "Cash on delivery, so nothing is paid yet. The parcel is held instead of packed.",
  },
  {
    title: "The shopper sees it on",
    text: "They open one link and see the garment worn, on a model or on their own photo.",
  },
  { title: "They answer", text: "Send it, change the colour or cancel. One tap, no account." },
  { title: "Then the parcel leaves", text: "The store sees the answer and the parcel is released." },
];

/** The steps scroll by, and the one picture next to them changes with each. */
export const HowItWorks = () => (
  <section id="how" className="how px-(--side) py-(--section)">
    <h2 data-enter="" className="text-section">
      How it works
    </h2>
    <div className="mt-9 grid items-start gap-x-[clamp(28px,4.4vw,64px)] md:mt-16 md:grid-cols-2">
      <div className="sticky top-3 z-2 bg-ground md:top-[12vh] md:col-start-2">
        <div className="card">
          <ProofFrame
            edge="settled"
            className="aspect-16/10 max-h-[calc(100svh-16rem)] w-full overflow-hidden md:aspect-square"
          >
            <div className="near absolute inset-0">
              <div className="absolute inset-0 grayscale">
                <Picture image={{ ...TEAL, alt: "" }} isOnModel loading="lazy" />
              </div>
              <div className="in-colour absolute inset-0 bg-photo">
                <Picture image={TEAL} isOnModel loading="lazy" />
              </div>
            </div>
          </ProofFrame>
          <div
            aria-hidden
            className="relative flex h-14 items-center justify-between overflow-hidden bg-paper px-4 md:h-16"
          >
            <span className="tag inline-grid perspective-[700px]">
              <span className="turns inline-grid transform-3d *:backface-hidden *:[grid-area:1/1]">
                <span className={labelOf("sent")}>{SAMPLE.customer.name} said send</span>
                <span className={cn(labelOf("waiting"), "rotate-y-180")}>Waiting for {SAMPLE.customer.name}</span>
              </span>
            </span>
            <b>{rupees(SAMPLE.order.total_inr)}</b>
            <span className="seal absolute inset-0 flex items-center bg-ink px-4 font-bold text-paper">Released</span>
          </div>
          <p className="py-2 text-small text-caption">{AI_CAPTION}</p>
        </div>
      </div>
      <div className="steps relative pl-6 max-md:mt-7 md:col-start-1 md:row-start-1 md:pl-7.5">
        <span className="absolute inset-y-0 left-0 w-0.5 bg-hairline" />
        <span className="done absolute inset-y-0 left-0 w-0.5 bg-ink" />
        <ol>
          {STEPS.map(({ title, text }, i) => (
            <li
              key={title}
              className="step grid max-w-[42ch] content-start justify-items-start gap-3 py-7.5 first:pt-0"
            >
              <span className="grid size-8 place-items-center bg-ink text-small font-semibold text-paper">
                {i + 1}
              </span>
              <h3 className="text-screen">{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  </section>
);
