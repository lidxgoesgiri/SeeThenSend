"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { Picture } from "@/components/proof/picture";
import { ProofFrame } from "@/components/proof/proof-frame";
import { StatusTag } from "@/components/proof/status-tag";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import type { Status } from "@/lib/copy/orders";
import { pictureCaption } from "@/lib/copy/tryon";
import { rupees } from "@/lib/format";

const COLOURS = [
  ["bg-ground", "ground"],
  ["bg-paper", "paper"],
  ["bg-photo", "photo"],
  ["bg-ink", "ink"],
  ["bg-caption", "caption"],
  ["bg-on-dark", "on-dark"],
  ["bg-hairline", "hairline"],
  ["bg-control", "control"],
  ["bg-hold", "hold"],
  ["bg-danger", "danger"],
] as const;

const SIZES = [
  ["text-display", "See it on you, then we send it."],
  ["text-section", "The shop photo, then the one that decides."],
  ["text-screen", "Meera, shall we send it?"],
  ["text-lead", "Cash-on-delivery parcels wait until the shopper has seen the garment on and answered."],
  ["text-body", "They open one link and see the garment worn, on a model or on their own photo."],
  ["text-small text-caption", "AI-generated try-on. The real fit may differ. ₹1,499 at the door."],
  ["text-label", "Held for you until tomorrow, 09:40"],
] as const;

const STATUSES: Status[] = [
  { look: "turn", text: "Send the message" },
  { look: "waiting", text: "Waiting for Meera" },
  { look: "sent", text: "Meera said send" },
  { look: "stopped", text: "Meera cancelled" },
];

export function Specimen() {
  const { data: catalog } = useSWR("catalog", api.catalog);
  const [turned, setTurned] = useState(1);

  return (
    <main id="main" className="grid gap-16 px-(--page) py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-section">Specimen</h1>
        <MotionToggle />
      </header>

      <section className="grid gap-4">
        <h2 className="text-screen">Colours</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {COLOURS.map(([background, name]) => (
            <li key={name} className="bg-paper">
              <span className={`block h-16 border border-ink ${background}`} />
              <span className="block p-2 text-small">{name}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-6">
        <h2 className="text-screen">Type</h2>
        {SIZES.map(([size, sample]) => (
          <p key={size} className={`max-w-[34ch] ${size}`}>
            {sample}
          </p>
        ))}
      </section>

      <section className="grid justify-items-start gap-5">
        <h2 className="text-screen">Status</h2>
        <ul className="flex flex-wrap gap-3">
          {STATUSES.map((status) => (
            <li key={status.text}>
              <StatusTag {...status} />
            </li>
          ))}
        </ul>
        <div className="flex min-h-13 flex-wrap items-center gap-4">
          <Button size="small" variant="outline" onClick={() => setTurned((turned + 1) % STATUSES.length)}>
            Turn it
          </Button>
          <StatusTag {...(STATUSES[turned] ?? { look: "turn", text: "" })} />
        </div>
      </section>

      <section className="grid justify-items-start gap-5">
        <h2 className="text-screen">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            Try the demo <ArrowRight aria-hidden />
          </Button>
          <Button variant="outline">See the measurements</Button>
          <Button variant="danger">Cancel the order</Button>
          <Button disabled>Send it in Plum</Button>
          <Button size="small">Try the demo</Button>
          <Button size="small" variant="outline">
            See it on me
          </Button>
        </div>
      </section>

      <section className="grid gap-5">
        <h2 className="text-screen">Eight garments</h2>
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {catalog?.products.flatMap((product) =>
            product.variants.map((variant) => (
              <li key={variant.id} className="grid content-start gap-2 bg-paper p-2.5">
                <ProofFrame edge="waiting" className="aspect-3/4">
                  <Picture image={variant.on_model?.image ?? variant.garment} />
                </ProofFrame>
                <p className="text-small text-caption">
                  {variant.on_model ? pictureCaption(variant.on_model) : "Garment photo."}
                </p>
                <p className="flex items-center gap-2 font-semibold">
                  <span className="size-7 border border-ink" style={{ background: variant.color_hex }} />
                  {variant.color_name}
                </p>
                <p className="text-small text-caption">
                  {product.title}, {rupees(product.price_inr)}
                </p>
              </li>
            )),
          )}
        </ul>
      </section>
    </main>
  );
}
