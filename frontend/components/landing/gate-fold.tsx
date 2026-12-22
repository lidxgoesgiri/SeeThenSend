import "@/styles/scenes/gate-fold.css";
import { Picture } from "@/components/proof/picture";
import type { Schema } from "@/lib/api/client";
import { GARMENTS, MUSTARD } from "@/lib/home";
import { TryDemo } from "./try-demo";

type FlapProps = { side: "first" | "last"; image: Schema<"ImageRef"> };

const Flap = ({ side, image }: FlapProps) => (
  <div className={`flap ${side}`}>
    <div className="face bg-photo">
      <Picture image={image} loading="lazy" />
      <span className="shade" />
    </div>
    <div className="face back bg-ink">
      <span className="absolute inset-3.5 border-2 border-dashed border-hold" />
    </div>
  </div>
);

/** A box that opens on the demo store. */
export const GateFold = () => {
  const kurta = GARMENTS.find(({ id }) => id === "kurta-teal");
  return (
    <section id="open" className="overflow-x-clip px-(--side) py-(--section)">
      <div className="gate grid grid-rows-[180px_auto_180px] md:h-[clamp(460px,44vw,560px)] md:grid-cols-[1fr_2fr_1fr] md:grid-rows-1">
        <Flap side="first" image={MUSTARD} />
        <div className="grid min-h-90 content-center justify-items-start gap-5 bg-paper px-[clamp(20px,3.6vw,48px)] py-8">
          <h2 className="max-w-[16ch] text-section">Open a demo store and answer as the shopper.</h2>
          <p>Six example orders are waiting. Nothing is sent to anyone.</p>
          <TryDemo />
        </div>
        {kurta && <Flap side="last" image={kurta.worn} />}
      </div>
      <p className="mt-3.5 text-small text-caption">Pictures are AI-generated try-ons.</p>
    </section>
  );
};
