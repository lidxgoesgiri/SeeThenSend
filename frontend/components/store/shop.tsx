"use client";

import { useId, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import { Loading } from "@/components/loading";
import { Choice } from "@/components/ui/choice";
import type { Schema } from "@/lib/api/client";
import { deal, isFirstDeal } from "@/lib/motion/deal";
import { ShopTile } from "./shop-tile";
import { useCatalog } from "./store-data";
import { StoreProblem } from "./store-problem";

type PaymentMethod = Schema<"PaymentMethod">;

const PAYMENTS: { id: PaymentMethod; name: string }[] = [
  { id: "cod", name: "Cash on delivery" },
  { id: "prepaid", name: "Paid online" },
];
const TITLE = {
  cod: "Place a cash-on-delivery order and watch it wait.",
  prepaid: "Place a paid order and watch it go straight out.",
} satisfies Record<PaymentMethod, string>;

const SHELF = "grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-4";

/** The shop of the demo store. What is ordered here turns up on its board. */
export function Shop() {
  const name = useId();
  const { data: catalog, error, mutate } = useCatalog();
  const [payment, setPayment] = useState<PaymentMethod>("cod");
  if (error && !catalog) return <StoreProblem error={error} reload={() => mutate()} />;
  return (
    // The cards may reach past the edge of a small screen on their way.
    <div className="mx-auto max-w-400 overflow-x-clip px-4 pt-5 pb-10 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-5">
        <h1 className="text-screen">{TITLE[payment]}</h1>
        <fieldset className="flex gap-2.5">
          <legend className="sr-only">Payment</legend>
          {PAYMENTS.map(({ id, name: text }) => (
            <Choice key={id} name={name} value={id} checked={id === payment} onChange={() => setPayment(id)} className="px-3.5">
              {text}
            </Choice>
          ))}
        </fieldset>
      </div>
      {catalog ? <Shelf products={catalog.products} payment={payment} /> : <EmptyShelf />}
    </div>
  );
}

type ShelfProps = { products: Schema<"Product">[]; payment: PaymentMethod };

function Shelf({ products, payment }: ShelfProps) {
  const shelf = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (shelf.current && isFirstDeal()) deal([...shelf.current.children]);
  }, []);

  /** Whoever comes with the keyboard has to see where they are. */
  function settle({ target, currentTarget }: FocusEvent) {
    if (!target.matches(":focus-visible")) return;
    for (const tile of currentTarget.children) tile.getAnimations().forEach((move) => move.finish());
  }

  return (
    <ul ref={shelf} onFocus={settle} className={SHELF}>
      {products.map((product) => (
        <ShopTile key={product.id} product={product} payment={payment} />
      ))}
    </ul>
  );
}

const EmptyShelf = () => (
  <Loading label="Loading the shop">
    <div className={SHELF}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="grid gap-3 bg-paper p-2.5 pb-24">
          <div className="aspect-3/4 max-h-[42svh] w-full bg-photo" />
          <div className="h-5 w-4/5 bg-photo" />
          <div className="h-12 bg-photo" />
        </div>
      ))}
    </div>
  </Loading>
);
