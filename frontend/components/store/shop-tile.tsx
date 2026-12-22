"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { ProblemNotice } from "@/components/problem-notice";
import { GarmentWipe } from "@/components/proof/garment-wipe";
import { PULL, tapeOf } from "@/components/proof/hold-tape";
import { ProofFrame } from "@/components/proof/proof-frame";
import { ColourChoice } from "@/components/shopper/colour-choice";
import { Button, TextButton } from "@/components/ui/button";
import { api, type Schema } from "@/lib/api/client";
import { shortCaption } from "@/lib/copy/tryon";
import { rupees } from "@/lib/format";
import { play } from "@/lib/motion/play";
import { useCommand } from "@/lib/use-command";
import { cn } from "@/lib/utils";
import { StartStore } from "./start-store";
import { useStoreToken } from "./store-data";

type Product = Schema<"Product">;
type Variant = Product["variants"][number];
type Order = Schema<"Order">;
type PaymentMethod = Schema<"PaymentMethod">;

type ShopTileProps = { product: Product; payment: PaymentMethod };

/** One garment. Its rows line up with those of its neighbours. */
export function ShopTile({ product: { title, price_inr, variants }, payment }: ShopTileProps) {
  const titleId = useId();
  const [variantId, setVariantId] = useState("");
  const [isWorn, setWorn] = useState(false);
  const variant = variants.find(({ id }) => id === variantId) ?? variants[0];
  if (!variant) return null;

  const { garment, on_model } = variant;
  const picture = (isWorn && on_model) || { kind: "garment" as const, image: garment };

  /** Every picture that one press can bring up is on its way as soon as somebody turns to this garment. */
  function fetchPictures() {
    for (const { garment, on_model } of variants) {
      new Image().src = garment.url;
      if (on_model) new Image().src = on_model.image.url;
    }
  }

  return (
    <li
      data-slot="tile"
      onPointerEnter={fetchPictures}
      onFocus={fetchPictures}
      className="row-span-4 grid origin-[50%_170%] grid-rows-subgrid gap-y-2.5 bg-paper p-2.5 inset-ring inset-ring-hairline"
    >
      <div>
        <figure className="grid gap-2">
          <ProofFrame className="aspect-3/4 max-h-[42svh] w-full overflow-hidden">
            <GarmentWipe image={picture.image} />
          </ProofFrame>
          <figcaption className="text-small text-caption">{shortCaption(picture)}</figcaption>
        </figure>
        {on_model && (
          <TextButton aria-describedby={titleId} onClick={() => setWorn(!isWorn)}>
            {isWorn ? "See the garment alone" : "See it on a model"}
          </TextButton>
        )}
      </div>
      <div className="leading-snug">
        <h2 id={titleId} className="font-bold">
          {title}
        </h2>
        <p>{rupees(price_inr)}</p>
      </div>
      <div className="@container">
        <ColourChoice
          options={variants.map(({ id, color_name, color_hex }) => ({ variant_id: id, color_name, color_hex }))}
          chosenId={variant.id}
          onChoose={setVariantId}
          className="flex-col @min-[15rem]:flex-row"
        />
      </div>
      <PlaceOrder key={`${variant.id} ${payment}`} variant={variant} payment={payment} />
    </li>
  );
}

type PlaceOrderProps = { variant: Variant; payment: PaymentMethod };

/** A button for one order. It keeps the order's own mark, so pressing it again after a lost answer orders nothing new. */
function PlaceOrder({ variant, payment }: PlaceOrderProps) {
  const token = useStoreToken();
  const { mutate } = useSWRConfig();
  const [client_ref] = useState(() => crypto.randomUUID());
  const [placed, setPlaced] = useState<Order | null>(null);
  const place = useCommand(async () => {
    const order = await api.placeOrder(token, { client_ref, variant_id: variant.id, payment_method: payment });
    void mutate<Schema<"OrderList">>("orders", (list) => list && { orders: [order, ...list.orders] }, {
      revalidate: false,
    });
    setPlaced(order);
  });
  if (placed) return <PlacedOrder order={placed} />;

  const isStoreOver = place.error?.type === "/problems/order-limit" || place.error?.type === "/problems/unauthorized";
  return (
    <div className="grid content-start gap-2">
      <Button className="w-full px-2.5" focusableWhenDisabled disabled={place.isClosed} onClick={() => place.run()}>
        {place.isRunning ? "Placing…" : `Order in ${variant.color_name}`}
      </Button>
      {place.error && (
        <ProblemNotice error={place.error} side="store" doing="sending">
          {isStoreOver && <StartStore>Start a new one</StartStore>}
        </ProblemNotice>
      )}
    </div>
  );
}

/** The tape in the place of the button, which leads to the order. */
function PlacedOrder({ order: { id, number, status, payment_method } }: { order: Order }) {
  const tape = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    tape.current?.focus();
    void play(tape.current, PULL, { duration: 420 });
  }, []);

  const isHeld = status === "on_hold";
  return (
    <Link
      ref={tape}
      href={`/store/orders/${id}`}
      data-slot="tape"
      className={cn(
        tapeOf(isHeld ? "turn" : "sent"),
        "-mx-2.5 flex min-h-13 flex-wrap content-center items-center justify-between gap-x-3 self-start px-2.5 no-underline",
      )}
    >
      {isHeld ? (
        <span>Order {number} is held.</span>
      ) : (
        <span>
          Order {number} goes straight out.{" "}
          <span className="font-normal">
            {payment_method === "prepaid" ? "It was paid online." : "It is below your hold limit."}
          </span>
        </span>
      )}{" "}
      <span className="underline underline-offset-4">Open it</span>
    </Link>
  );
}
