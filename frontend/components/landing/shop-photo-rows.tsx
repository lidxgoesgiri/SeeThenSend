import "@/styles/scenes/shop-photo-rows.css";
import { labelOf } from "@/components/proof/label";
import { Picture } from "@/components/proof/picture";
import { AI_CAPTION } from "@/lib/copy/tryon";
import { GARMENTS } from "@/lib/home";
import { cn } from "@/lib/utils";

/** Every shop photo lies flat, stands up, and turns into the same garment being worn. */
export const ShopPhotoRows = () => (
  <section id="worn" className="worn overflow-x-clip px-(--side) py-(--section)">
    <h2 data-enter="" className="mb-9 max-w-[15ch] text-section md:mb-14">
      The shop photo, then the one that decides.
    </h2>
    {GARMENTS.map(({ id, title, colour, price, photo, worn }) => (
      <article
        key={id}
        className="relative grid gap-x-[clamp(24px,3.6vw,48px)] gap-y-4.5 py-8 md:grid-cols-[minmax(150px,220px)_minmax(0,1fr)] md:py-11"
      >
        <span data-enter="" className="crease absolute inset-x-0 top-0 h-px bg-ink" />
        <div className="grid gap-1 md:sticky md:top-[14vh] md:self-start">
          <h3 className="text-screen">{title}</h3>
          <p>
            {colour} · {price}
          </p>
          <p className="text-small text-caption">{AI_CAPTION} The shop photo is AI-generated too.</p>
        </div>
        <div className="track perspective-[1100px]">
          <div className="frame relative aspect-5/4 max-h-[calc(100svh-8rem)] w-full overflow-hidden bg-photo">
            <div className="sheet">
              <div className="near absolute inset-0">
                <Picture image={photo} kind="garment" loading="lazy" />
              </div>
              <span className={cn(labelOf("stopped"), "absolute top-2.5 left-2.5 -rotate-2 md:top-4.5 md:left-4.5")}>
                Shop photo
              </span>
            </div>
            <span className="line" />
            <div className="sheet swept">
              <div className="near absolute inset-0">
                <Picture image={worn} kind="on_model" loading="lazy" />
              </div>
              <span className={cn(labelOf("sent"), "absolute right-2.5 bottom-2.5 rotate-2 md:right-4.5 md:bottom-4.5")}>
                Worn
              </span>
            </div>
            <span className="shade" />
          </div>
        </div>
      </article>
    ))}
  </section>
);
