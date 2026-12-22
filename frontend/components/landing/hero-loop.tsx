"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { GarmentWipe } from "@/components/proof/garment-wipe";
import { HoldTape } from "@/components/proof/hold-tape";
import { Picture } from "@/components/proof/picture";
import { ProofFrame } from "@/components/proof/proof-frame";
import { StatusTag } from "@/components/proof/status-tag";
import { ColourChoice } from "@/components/shopper/colour-choice";
import { Receipt } from "@/components/shopper/receipt";
import { Button, TextButton } from "@/components/ui/button";
import { storeStatus } from "@/lib/copy/orders";
import { pictureCaption } from "@/lib/copy/tryon";
import { rupees } from "@/lib/format";
import { SAMPLE, TEAL } from "@/lib/home";
import { load } from "@/lib/picture";
import { optionOf, receipt, tape } from "@/lib/shopper";
import { cn } from "@/lib/utils";

type Answer = "shopper_send" | "shopper_cancel";

const { now, zone, customer, title, order: asked } = SAMPLE;

/** One order from both sides: an answer on the shopper's page turns the label in the store. */
export function HeroLoop() {
  const [chosenId, setChosenId] = useState(asked.ordered_variant_id);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const order = { ...asked, current_variant_id: chosenId, resolution: answer };
  const chosen = optionOf(order, chosenId);
  const packed = answer === "shopper_send" ? chosen : optionOf(order, asked.ordered_variant_id);

  // Fetched before anybody asks for it, so that the change shows at once.
  useEffect(() => void load(TEAL.url).catch(() => {}), []);

  if (!chosen || !packed) return null;
  // Both sides of the answer are always there, one on the other, so the page keeps its height.
  const outcome = receipt({ ...order, resolution: answer ?? "shopper_send" });

  function change(next: Answer | null) {
    flushSync(() => {
      setAnswer(next);
      if (!next) setChosenId(asked.ordered_variant_id);
    });
    heading.current?.focus();
  }

  return (
    <>
      <section
        aria-label="The shopper's page, to try out"
        className="proof-sheet w-full max-w-104 perspective-[1000px] lg:col-start-2 lg:row-span-2 lg:row-start-1"
      >
        <div className="phone border border-ink bg-ground">
          <header className="flex h-12 items-center justify-between gap-1.5 border-b border-hairline bg-paper px-4">
            <p className="font-bold">
              {order.store_name} <span className="text-small font-normal text-caption">demo store</span>
            </p>
            <p className="text-small text-caption">Order {order.number}</p>
          </header>
          <HoldTape {...tape(order, now, zone)} />
          <ProofFrame
            edge={answer ? "settled" : "waiting"}
            className="h-[clamp(200px,calc(100svh-570px),330px)] overflow-hidden max-lg:h-80"
          >
            <GarmentWipe picture={chosen.picture} />
          </ProofFrame>
          <p className="px-4 pt-2 pb-3 text-small text-caption">{pictureCaption(chosen.picture)}</p>
          <div className="grid *:[grid-area:1/1]">
            <div className={cn("grid content-between gap-3", answer && "invisible")}>
              <div className="grid gap-3 px-4">
                <div>
                  <h2 ref={answer ? undefined : heading} tabIndex={-1} className="text-screen">
                    {order.first_name}, shall we send it?
                  </h2>
                  <p>
                    {title} in {chosen.color_name}
                    <br />
                    {rupees(order.total_inr)} at the door
                  </p>
                </div>
                <ColourChoice
                  options={order.options}
                  orderedId={asked.ordered_variant_id}
                  chosenId={chosenId}
                  onChoose={setChosenId}
                />
              </div>
              <div className="grid border-t border-hairline bg-paper px-4 pt-3">
                <Button onClick={() => change("shopper_send")}>Send it in {chosen.color_name}</Button>
                <TextButton className="justify-self-start" onClick={() => change("shopper_cancel")}>
                  Cancel my order
                </TextButton>
              </div>
            </div>
            <div className={cn("grid grid-rows-[auto_1fr] gap-3", !answer && "invisible")}>
              <div className="px-4">
                <h2 ref={answer ? heading : undefined} tabIndex={-1} className="text-screen">
                  {outcome.title}
                </h2>
                <p>
                  {title} in {packed.color_name}
                </p>
              </div>
              <Receipt stamp={outcome.stamp} text={outcome.text} isFresh={answer !== null}>
                <TextButton onClick={() => change(null)}>Start over</TextButton>
              </Receipt>
            </div>
          </div>
          <p className="bg-paper px-4 pb-3 text-small text-caption">Recorded pictures. Nothing is sent.</p>
        </div>
      </section>
      <div data-slot="sample-order" className="order-row @container max-w-184 md:self-start">
        <div className="grid grid-cols-[3.75rem_1fr] items-center gap-x-4 gap-y-2 bg-paper p-3 pr-4 @min-[30rem]:grid-cols-[5.25rem_1fr_auto]">
          <ProofFrame className="row-span-2 aspect-3/4 self-start @min-[30rem]:row-span-1">
            <Picture image={packed.picture.image} kind={packed.picture.kind} />
          </ProofFrame>
          <div>
            <p className="font-bold">
              Order {order.number}, {customer.name}, {customer.city}
            </p>
            <p className="text-small text-caption">
              {title} in {packed.color_name}
              <br />
              {rupees(order.total_inr)} cash on delivery
            </p>
          </div>
          <StatusTag
            {...storeStatus({ ...order, customer, message_sent_at: now.toISOString() })}
            delay={120}
            className="justify-self-start"
          />
        </div>
      </div>
    </>
  );
}
