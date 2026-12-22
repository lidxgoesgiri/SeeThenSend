import "@/styles/scenes/opening.css";
import { preload } from "react-dom";
import { buttonVariants } from "@/components/ui/button";
import { MAROON } from "@/lib/home";
import { cn } from "@/lib/utils";
import { HeroLoop } from "./hero-loop";
import { LinkStage } from "./link-stage";
import { TryDemo } from "./try-demo";

/** The first sheet leans back, and the black stage under it stands up in its place. */
export function Opening() {
  // The largest thing on the first screen, so it comes before the scripts.
  preload(MAROON.url, { as: "image", fetchPriority: "high" });
  return (
    <section id="opening" className="opening overflow-x-clip">
      <div className="first px-(--side)">
        <div className="sheet grid gap-5 pt-6 pb-12 md:max-lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:min-h-[calc(100dvh-3.75rem)] lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_auto] lg:content-center lg:gap-x-10 lg:gap-y-6.5 lg:py-10 xl:grid-cols-[minmax(0,1fr)_23.25rem] xl:gap-x-14">
          <div className="lead grid gap-5 md:max-lg:col-span-2 lg:gap-6.5 lg:self-end">
            <h1 className="text-display">See it on you, then we send it.</h1>
            <p className="max-w-[46ch] md:text-lead">
              At one large Indian marketplace, 24 of 100 cash-on-delivery orders were not delivered in{" "}
              <span className="whitespace-nowrap">mid-2025</span>. Here the parcel waits until the shopper sees the garment on
              and answers.
            </p>
            <TryDemo>
              <a
                href="#meas"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "max-md:min-h-11 max-md:bg-transparent max-md:px-0 max-md:py-0 max-md:text-small max-md:font-medium max-md:underline max-md:[--edge:transparent]",
                )}
              >
                See the measurements
              </a>
            </TryDemo>
          </div>
          <HeroLoop />
        </div>
      </div>
      <LinkStage />
    </section>
  );
}
