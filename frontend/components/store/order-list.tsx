"use client";

import { useDeferredValue, useId, useLayoutEffect, useRef, ViewTransition, type Ref } from "react";
import { Loading } from "@/components/loading";
import { Picture } from "@/components/proof/picture";
import { labelOf } from "@/components/proof/status-tag";
import type { Schema } from "@/lib/api/client";
import { firstName, storeStatus } from "@/lib/copy/orders";
import { play } from "@/lib/motion/play";
import { boardAddress, groupOf, inOrder, type Group, type Tab } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BoardLink } from "./board-link";

type Order = Schema<"Order">;

const TABS: { id: Tab; name: string }[] = [
  { id: "all", name: "All" },
  { id: "your-turn", name: "Your turn" },
  { id: "waiting", name: "Waiting" },
  { id: "done", name: "Done" },
];

const NOTHING = {
  "your-turn": "Nothing needs you right now.",
  waiting: "Nobody is deciding right now.",
  done: "Nothing finished yet.",
} satisfies Record<Group, string>;

const inTab = (orders: Order[], tab: Tab) => (tab === "all" ? orders : orders.filter((order) => groupOf(order) === tab));

type OrderListProps = {
  Title: "h1" | "h2";
  titleRef: Ref<HTMLHeadingElement>;
  /** Undefined until they are read. */
  orders: Order[] | undefined;
  tab: Tab;
  /** The order in the address. It stays open when another tab is chosen. */
  openId: string | null;
  /** The order next to the list. */
  shownId: string | null;
  className?: string;
};

export function OrderList({ Title, titleRef, orders, tab, openId, shownId, className }: OrderListProps) {
  const titleId = useId();
  // A list that was read again is drawn as a transition, and so its rows move to their new places.
  const drawn = useDeferredValue(orders);
  const rows = drawn && inOrder(inTab(drawn, tab));
  return (
    <section aria-labelledby={titleId} className={cn("@container grid content-start gap-3", className)}>
      <Title id={titleId} ref={titleRef} tabIndex={-1} className="justify-self-start text-screen">
        Orders
      </Title>
      <nav aria-label="Which orders" className="flex">
        {TABS.map(({ id, name }) => (
          <BoardLink
            key={id}
            href={boardAddress(openId, id)}
            aria-current={id === tab ? "page" : undefined}
            className="inline-flex min-h-11 items-center px-2.5 text-small font-medium whitespace-nowrap no-underline aria-[current]:bg-ink aria-[current]:text-paper"
          >
            {name} {orders && inTab(orders, id).length}
          </BoardLink>
        ))}
      </nav>
      {rows ? <Rows rows={rows} tab={tab} shownId={shownId} /> : <EmptyRows />}
    </section>
  );
}

type RowsProps = { rows: Order[]; tab: Tab; shownId: string | null };

function Rows({ rows, tab, shownId }: RowsProps) {
  const bar = useBar(shownId);
  if (rows.length === 0) return tab !== "all" && <p>{NOTHING[tab]}</p>;
  const areTryOns = rows.every(({ picture }) => picture.kind !== "garment");
  return (
    <>
      <p className="text-small text-caption">Pictures are AI-generated{areTryOns && " try-ons"}.</p>
      <ul className="border-t border-hairline">
        {rows.map((order) => {
          const isShown = order.id === shownId;
          return (
            <ViewTransition
              key={order.id}
              default="none"
              update={{ open: "none", default: isShown ? "row row-shown" : "row" }}
            >
              <OrderRow order={order} tab={tab} bar={isShown ? bar : null} />
            </ViewTransition>
          );
        })}
      </ul>
    </>
  );
}

/** The bar next to the open order. It is carried along by its row, and it slides over when another order is opened. */
function useBar(shownId: string | null) {
  const bar = useRef<HTMLSpanElement>(null);
  const last = useRef<{ id: string | null; top: number | undefined }>(null);

  useLayoutEffect(() => {
    const top = bar.current?.parentElement?.offsetTop;
    const from = last.current;
    last.current = { id: shownId, top };
    if (!from || from.id === shownId || from.top === undefined || top === undefined || from.top === top) return;
    const slide = [{ transform: `translateY(${from.top - top}px)` }, { transform: "none" }];
    void play(bar.current, slide, { duration: 320 });
  });
  return bar;
}

type OrderRowProps = {
  order: Order;
  tab: Tab;
  /** Only for the order that is open. */
  bar: Ref<HTMLSpanElement> | null;
};

function OrderRow({ order, tab, bar }: OrderRowProps) {
  const { id, product, current_variant, customer, picture } = order;
  const { look, text } = storeStatus(order);
  return (
    <li className="relative border-b border-hairline bg-paper">
      <BoardLink
        href={boardAddress(id, tab)}
        aria-current={bar !== null || undefined}
        className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-3 pl-4.5 no-underline hover:[&_b]:underline @xl:grid-cols-[56px_minmax(0,1fr)_auto] @xl:items-center"
      >
        <span className="relative row-span-2 h-17.5 bg-photo @xl:row-span-1">
          <Picture image={picture.image} />
        </span>
        <span className="grid gap-0.5">
          <b className="leading-tight underline-offset-4">{product.title}</b>
          <span className="text-small text-caption">
            {current_variant.color_name} · {firstName(customer.name)}, {customer.city}
          </span>
        </span>
        <span className={cn(labelOf(look), "justify-self-start")}>{text}</span>
      </BoardLink>
      {bar && <span ref={bar} aria-hidden data-slot="bar" className="absolute inset-y-0 left-0 z-10 w-1.5 bg-ink" />}
    </li>
  );
}

const EmptyRows = () => (
  <Loading label="Loading your orders">
    <div className="mt-8 border-t border-hairline">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-hairline bg-paper p-3 pl-4.5">
          <div className="h-17.5 w-14 bg-photo" />
          <div className="grid flex-1 content-start gap-2">
            <div className="h-5 w-3/5 bg-photo" />
            <div className="h-4 w-2/5 bg-photo" />
          </div>
        </div>
      ))}
    </div>
  </Loading>
);
